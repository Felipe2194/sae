// Consultas a la base de Frevi para los límites de uso (lib/frevi/guardia.ts
// decide; acá solo se cuenta y se registra). Todas corren dentro de
// conOrganizacion(), así que RLS ya filtra por organización.

import type { Conteos } from "./guardia";
import type { Db } from "./repo";

/** Clave de límite para el chat de prueba. */
export const claveUsuario = (usuarioId: string) => `usuario:${usuarioId}`;

/**
 * Quién pregunta: en el chat de prueba, un usuario de SAE; en el chat público,
 * la huella cifrada de la IP (lib/frevi/huella.ts), nunca la IP ni un nombre.
 */
export type Quien = { usuarioId: string } | { huella: string };

export const claveDe = (q: Quien) => ("usuarioId" in q ? claveUsuario(q.usuarioId) : `huella:${q.huella}`);

/**
 * Serializa las preguntas de una misma persona: si llegan 100 juntas, se
 * cuentan de a una y no pasan todas a la vez antes de que se registre la
 * primera. El bloqueo se suelta solo al terminar la transacción.
 */
export async function trabarPorClave(db: Db, clave: string) {
  await db`select pg_advisory_xact_lock(hashtext(${"frevi:" + clave}))`;
}

/** Inicio del día de hoy en Argentina, para el tope de gasto diario. */
function inicioDelDiaArgentina(ahora = new Date()): string {
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(ahora);
  return `${dia}T00:00:00-03:00`;
}

export async function contarUso(
  db: Db,
  datos: { quien: Quien; conversacionId: string | null; rafagaSegundos: number },
): Promise<Conteos> {
  const clave = claveDe(datos.quien);
  const deQuien =
    "usuarioId" in datos.quien ? db`c.usuario_id = ${datos.quien.usuarioId}` : db`c.huella = ${datos.quien.huella}`;
  const [c] = await db<
    {
      segundos: number;
      minuto: number;
      hora: number;
      dia: number;
      conversacion: number;
      inyecciones: number;
      global_minuto: number;
      gasto: string | null;
      bloqueado_hasta: Date | null;
    }[]
  >`
    with mios as (
      select m.rol, m.creado_el, m.motivo, m.origen, m.conversacion_id
      from frevi_mensajes m
      join frevi_conversaciones c on c.id = m.conversacion_id
      where ${deQuien}
        and m.creado_el > now() - interval '1 day'
    )
    select
      count(*) filter (where rol = 'estudiante' and creado_el > now() - make_interval(secs => ${datos.rafagaSegundos}))::int as segundos,
      count(*) filter (where rol = 'estudiante' and creado_el > now() - interval '1 minute')::int as minuto,
      count(*) filter (where rol = 'estudiante' and creado_el > now() - interval '1 hour')::int as hora,
      count(*) filter (where rol = 'estudiante')::int as dia,
      -- En la conversación cuentan solo las respuestas reales (modelo o pregunta
      -- frecuente): un "hola" o un "gracias" no gastan una de las 5.
      count(*) filter (where rol = 'frevi' and origen in ('modelo', 'faq')
                         and conversacion_id = ${datos.conversacionId}::uuid)::int as conversacion,
      count(*) filter (where rol = 'frevi' and motivo = 'inyeccion' and creado_el > now() - interval '1 hour')::int as inyecciones,
      -- Toda la organización (RLS ya filtra por organización), no solo este usuario.
      (select count(*) from frevi_mensajes
        where rol = 'estudiante' and creado_el > now() - interval '1 minute')::int as global_minuto,
      (select coalesce(sum(costo_usd), 0) from frevi_mensajes
        where creado_el >= ${inicioDelDiaArgentina()}::timestamptz) as gasto,
      (select max(hasta) from frevi_bloqueos where clave = ${clave} and hasta > now()) as bloqueado_hasta
    from mios`;
  return {
    ultimosSegundos: c.segundos,
    ultimoMinuto: c.minuto,
    ultimaHora: c.hora,
    ultimoDia: c.dia,
    enConversacion: c.conversacion,
    inyeccionesUltimaHora: c.inyecciones,
    globalUltimoMinuto: c.global_minuto,
    gastoHoyUsd: Number(c.gasto ?? 0),
    bloqueadoHasta: c.bloqueado_hasta ? new Date(c.bloqueado_hasta) : null,
  };
}

export async function bloquear(db: Db, quien: Quien, motivo: string, minutos: number) {
  await db`
    insert into frevi_bloqueos (organizacion_id, clave, motivo, hasta)
    values (frevi_org_actual(), ${claveDe(quien)}, ${motivo}, now() + make_interval(mins => ${minutos}))`;
}

export interface BloqueoActivo {
  clave: string;
  /** Usuario de SAE, si la clave es de un usuario. */
  usuarioId: string | null;
  motivo: string;
  hasta: Date;
}

export async function bloqueosActivos(db: Db): Promise<BloqueoActivo[]> {
  const filas = await db<{ clave: string; motivo: string; hasta: Date }[]>`
    select clave, (array_agg(motivo order by hasta desc))[1] as motivo, max(hasta) as hasta
    from frevi_bloqueos where hasta > now()
    group by clave order by max(hasta) desc`;
  return filas.map((f) => ({
    ...f,
    usuarioId: f.clave.startsWith("usuario:") ? f.clave.slice("usuario:".length) : null,
  }));
}

/** Levanta los bloqueos vigentes de una clave (desde la pantalla de revisión). */
export async function levantarBloqueos(db: Db, clave: string, por: string) {
  await db`
    update frevi_bloqueos set hasta = now(), levantado_por = ${por}
    where clave = ${clave} and hasta > now()`;
}

/** Guarda una respuesta que no pasó por el modelo (costo cero). */
export async function guardarRespuestaSinModelo(
  db: Db,
  datos: { id: string; conversacionId: string; texto: string; origen: "faq" | "fijo" | "limite"; motivo: string | null },
) {
  await db`
    insert into frevi_mensajes (id, organizacion_id, conversacion_id, rol, contenido, costo_usd, origen, motivo)
    values (${datos.id}, frevi_org_actual(), ${datos.conversacionId}, 'frevi', ${datos.texto}, 0,
            ${datos.origen}, ${datos.motivo})`;
}

/**
 * Reserva el gasto de una respuesta ANTES de llamar al modelo: guarda la fila de
 * la respuesta (todavía vacía) con un costo estimado. Así el tope de gasto diario
 * cuenta lo que está por gastarse y varias consultas a la vez no lo pasan de largo
 * mientras el modelo todavía no respondió. Cuando la respuesta llega,
 * guardarRespuesta() pisa esta fila (mismo id) con el texto y el costo real; si la
 * conexión se corta, queda cobrado el estimado (OWASP LLM10: consumo sin límite).
 */
export async function reservarRespuesta(
  db: Db,
  datos: { id: string; conversacionId: string; costoEstimadoUsd: number },
) {
  await db`
    insert into frevi_mensajes (id, organizacion_id, conversacion_id, rol, contenido, costo_usd, origen, motivo)
    values (${datos.id}, frevi_org_actual(), ${datos.conversacionId}, 'frevi', '', ${datos.costoEstimadoUsd},
            'modelo', 'reserva')
    on conflict (id) do nothing`;
}
