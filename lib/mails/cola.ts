// Cola de envío: la tabla mail_envio con estado = 'pendiente'. Se procesa
// de a tandas cortas respetando un máximo de mails por minuto (todas las
// organizaciones comparten la casilla remitente, así que el límite es
// global). La llaman:
//   - /api/cron/mails (un cron externo o de Vercel, con CRON_SECRET),
//   - la página de Mails mientras queden pendientes (cada ~20 s),
//   - las acciones que encolan, con after() apenas responden.
// Varias a la vez no se pisan: cada una toma filas con `for update skip
// locked`.
//
// Corre como superuser (sql, no withUser): sae_app no tiene UPDATE sobre
// mail_envio, y la cola atiende pedidos de cualquier organización.

import { sql } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  ErrorPermanente,
  ErrorTemporal,
  limitePorMinuto,
  proveedorActual,
  type Proveedor,
} from "./proveedores";

export const MAX_INTENTOS = 5;

type Fila = {
  id: string;
  destinatario: string;
  asunto: string;
  cuerpo_html: string;
  cuerpo_texto: string;
  intentos: number;
};

export type ResumenCola = { enviados: number; fallidos: number; reintentar: number; pendientes: number };

// Espera antes del próximo intento: 1, 2, 4, 8… minutos (tope 1 hora), o
// lo que pida el proveedor (Retry-After).
export function esperaReintento(intentos: number, pedidoSeg?: number): number {
  if (pedidoSeg && pedidoSeg > 0) return Math.min(pedidoSeg, 3600);
  return Math.min(60 * 2 ** Math.max(0, intentos - 1), 3600);
}

export async function procesarCola(
  opciones: { maximo?: number; proveedor?: Proveedor } = {},
): Promise<ResumenCola> {
  const proveedor = opciones.proveedor ?? proveedorActual();
  const maximo = opciones.maximo ?? 25;

  // Envíos que quedaron "enviando" porque la función se cortó a mitad de
  // camino: vuelven a la cola. (No hay forma de saber si salieron: es
  // preferible un duplicado raro a un mail que nunca llega.)
  await sql`
    update mail_envio
    set estado = 'pendiente'
    where estado = 'enviando' and proximo_intento < now() - interval '10 minutes'
  `;

  const [{ recientes }] = await sql<[{ recientes: number }]>`
    select count(*)::int as recientes from mail_envio
    where enviado_en > now() - interval '1 minute'
  `;
  const cupo = Math.min(maximo, limitePorMinuto() - recientes);

  const resumen: ResumenCola = { enviados: 0, fallidos: 0, reintentar: 0, pendientes: 0 };

  if (cupo > 0) {
    const filas = await sql<Fila[]>`
      update mail_envio
      set estado = 'enviando', proximo_intento = now(), proveedor = ${proveedor.nombre}
      where id in (
        select id from mail_envio
        where estado = 'pendiente' and proximo_intento <= now()
        order by proximo_intento, creado_en
        limit ${cupo}
        for update skip locked
      )
      returning id, destinatario, asunto, cuerpo_html, cuerpo_texto, intentos
    `;

    // De a uno: el límite por minuto es de la casilla, mandar en paralelo
    // solo haría que Microsoft corte antes.
    for (const f of filas) {
      try {
        const r = await proveedor.enviar({
          envioId: f.id,
          para: f.destinatario,
          asunto: f.asunto,
          html: f.cuerpo_html,
          texto: f.cuerpo_texto,
        });
        await sql`
          update mail_envio
          set estado = ${r.simulado ? "simulado" : "enviado"}, enviado_en = now(),
              mensaje_id = ${r.mensajeId}, intentos = intentos + 1, ultimo_error = null
          where id = ${f.id}
        `;
        resumen.enviados++;
      } catch (e) {
        const intentos = f.intentos + 1;
        const mensaje = e instanceof Error ? e.message : String(e);
        const definitivo = e instanceof ErrorPermanente || intentos >= MAX_INTENTOS;
        if (definitivo) {
          await sql`
            update mail_envio
            set estado = 'fallido', intentos = ${intentos}, ultimo_error = ${mensaje.slice(0, 1000)}
            where id = ${f.id}
          `;
          resumen.fallidos++;
        } else {
          const espera = esperaReintento(intentos, e instanceof ErrorTemporal ? e.reintentarEnSeg : undefined);
          await sql`
            update mail_envio
            set estado = 'pendiente', intentos = ${intentos}, ultimo_error = ${mensaje.slice(0, 1000)},
                proximo_intento = now() + make_interval(secs => ${espera})
            where id = ${f.id}
          `;
          resumen.reintentar++;
        }
        logger.warn("Envío de mail falló", { envioId: f.id, intentos, definitivo, error: mensaje });
        // Si el proveedor pide frenar (límite), no seguir con el resto: lo
        // que se había tomado vuelve a la cola para después de la espera.
        if (e instanceof ErrorTemporal && e.reintentarEnSeg) {
          const resto = filas.slice(filas.indexOf(f) + 1).map((x) => x.id);
          if (resto.length > 0) {
            await sql`
              update mail_envio
              set estado = 'pendiente',
                  proximo_intento = now() + make_interval(secs => ${e.reintentarEnSeg})
              where id in ${sql(resto)}
            `;
          }
          break;
        }
      }
    }
  }

  const [{ pendientes }] = await sql<[{ pendientes: number }]>`
    select count(*)::int as pendientes from mail_envio where estado in ('pendiente', 'enviando')
  `;
  resumen.pendientes = pendientes;
  return resumen;
}
