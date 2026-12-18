// Consultas a la base de Frevi para los límites de uso (lib/frevi/guardia.ts
// decide; acá solo se cuenta y se registra). Todas corren dentro de
// conOrganizacion(), así que RLS ya filtra por organización.

import type { Conteos, GastosHoy } from "./guardia";
import type { Db } from "./repo";

/** Clave de límite para el chat de prueba. */
export const claveUsuario = (usuarioId: string) => `usuario:${usuarioId}`;

/**
 * Quién pregunta: en el chat de prueba, un usuario de SAE; en el chat público,
 * la huella cifrada del dispositivo (o de la IP, si no hay cookie) y la huella
 * cifrada de la red (lib/frevi/huella.ts), nunca la IP ni un nombre.
 */
export type Quien = { usuarioId: string } | { huella: string; red?: string; nuevo?: boolean };

export const claveDe = (q: Quien) => ("usuarioId" in q ? claveUsuario(q.usuarioId) : `huella:${q.huella}`);

/** Clave de límite de toda una red (chat público): para pausar una conexión entera. */
export const claveRed = (red: string) => `red:${red}`;

/** Red de quien pregunta, si la tiene (solo el chat público). */
export const redDe = (q: Quien): string | null => ("red" in q && q.red ? q.red : null);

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
  const red = redDe(datos.quien);
  const claveDeRed = red ? claveRed(red) : null;
  const canal = "usuarioId" in datos.quien ? "prueba" : "publico";
  const inicioDia = inicioDelDiaArgentina();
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
      modelo_minuto: number;
      red_minuto: number;
      red_hora: number;
      red_nuevos_minuto: number;
      red_nuevos_hora: number;
      red_inyecciones: number;
      gasto_red: string | null;
      gasto_canal: string | null;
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
      count(*) filter (where rol = 'frevi' and origen in ('modelo', 'faq', 'guardada')
                         and conversacion_id = ${datos.conversacionId}::uuid)::int as conversacion,
      count(*) filter (where rol = 'frevi' and motivo = 'inyeccion' and creado_el > now() - interval '1 hour')::int as inyecciones,
      -- Toda la organización (RLS ya filtra por organización), no solo este usuario.
      (select count(*) from frevi_mensajes
        where rol = 'estudiante' and creado_el > now() - interval '1 minute')::int as global_minuto,
      (select coalesce(sum(costo_usd), 0) from frevi_mensajes
        where creado_el >= ${inicioDia}::timestamptz) as gasto,
      -- Bloqueo del dispositivo o de toda su red (chat público).
      (select max(hasta) from frevi_bloqueos
        where (clave = ${clave} or clave = ${claveDeRed}) and hasta > now()) as bloqueado_hasta,
      -- Llamadas al modelo de toda la organización en el último minuto (interruptor general).
      (select count(*) from frevi_mensajes
        where rol = 'frevi' and origen = 'modelo' and creado_el > now() - interval '1 minute')::int as modelo_minuto,
      -- Chat público: todo lo que llegó desde la misma red, de todos los dispositivos.
      (select count(*) from frevi_mensajes rm join frevi_conversaciones rc on rc.id = rm.conversacion_id
        where ${red}::text is not null and rc.red = ${red} and rm.rol = 'estudiante'
          and rm.creado_el > now() - interval '1 minute')::int as red_minuto,
      (select count(*) from frevi_mensajes rm join frevi_conversaciones rc on rc.id = rm.conversacion_id
        where ${red}::text is not null and rc.red = ${red} and rm.rol = 'estudiante'
          and rm.creado_el > now() - interval '1 hour')::int as red_hora,
      -- Dispositivos que aparecieron por primera vez desde esta red (quien borra la
      -- cookie en cada pedido es un dispositivo nuevo cada vez).
      (select count(*) from (
         select huella, min(creado_el) as primero from frevi_conversaciones
         where ${red}::text is not null and red = ${red} and creado_el > now() - interval '1 day'
         group by huella) d
        where d.primero > now() - interval '1 minute')::int as red_nuevos_minuto,
      (select count(*) from (
         select huella, min(creado_el) as primero from frevi_conversaciones
         where ${red}::text is not null and red = ${red} and creado_el > now() - interval '1 day'
         group by huella) d
        where d.primero > now() - interval '1 hour')::int as red_nuevos_hora,
      (select count(*) from frevi_mensajes rm join frevi_conversaciones rc on rc.id = rm.conversacion_id
        where ${red}::text is not null and rc.red = ${red} and rm.rol = 'frevi' and rm.motivo = 'inyeccion'
          and rm.creado_el > now() - interval '1 hour')::int as red_inyecciones,
      (select coalesce(sum(rm.costo_usd), 0) from frevi_mensajes rm join frevi_conversaciones rc on rc.id = rm.conversacion_id
        where ${red}::text is not null and rc.red = ${red}
          and rm.creado_el >= ${inicioDia}::timestamptz) as gasto_red,
      (select coalesce(sum(rm.costo_usd), 0) from frevi_mensajes rm join frevi_conversaciones rc on rc.id = rm.conversacion_id
        where rc.canal = ${canal} and rm.creado_el >= ${inicioDia}::timestamptz) as gasto_canal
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
    modeloUltimoMinuto: c.modelo_minuto,
    redUltimoMinuto: c.red_minuto,
    redUltimaHora: c.red_hora,
    dispositivoNuevo: "nuevo" in datos.quien && datos.quien.nuevo === true,
    redNuevosUltimoMinuto: c.red_nuevos_minuto,
    redNuevosUltimaHora: c.red_nuevos_hora,
    redInyeccionesUltimaHora: c.red_inyecciones,
    gastoRedHoyUsd: Number(c.gasto_red ?? 0),
    gastoCanalHoyUsd: Number(c.gasto_canal ?? 0),
  };
}

/** Clave del candado de gasto de toda la organización (RLS ya separa organizaciones). */
export const CLAVE_GASTO = "gasto";

/**
 * Lo gastado hoy (toda la organización, este canal y esta red), releído aparte
 * de contarUso(): se llama con el candado de gasto tomado, así cada consulta ve
 * las reservas que ya confirmaron las anteriores (read committed relee por sentencia).
 */
export async function releerGastoDeHoy(db: Db, quien: Quien): Promise<GastosHoy> {
  const red = redDe(quien);
  const canal = "usuarioId" in quien ? "prueba" : "publico";
  const inicioDia = inicioDelDiaArgentina();
  const [g] = await db<{ gasto: string | null; gasto_canal: string | null; gasto_red: string | null }[]>`
    select
      (select coalesce(sum(costo_usd), 0) from frevi_mensajes
        where creado_el >= ${inicioDia}::timestamptz) as gasto,
      (select coalesce(sum(rm.costo_usd), 0) from frevi_mensajes rm join frevi_conversaciones rc on rc.id = rm.conversacion_id
        where rc.canal = ${canal} and rm.creado_el >= ${inicioDia}::timestamptz) as gasto_canal,
      (select coalesce(sum(rm.costo_usd), 0) from frevi_mensajes rm join frevi_conversaciones rc on rc.id = rm.conversacion_id
        where ${red}::text is not null and rc.red = ${red}
          and rm.creado_el >= ${inicioDia}::timestamptz) as gasto_red`;
  return {
    gastoHoyUsd: Number(g?.gasto ?? 0),
    gastoCanalHoyUsd: Number(g?.gasto_canal ?? 0),
    gastoRedHoyUsd: Number(g?.gasto_red ?? 0),
  };
}

export async function bloquear(db: Db, quien: Quien, motivo: string, minutos: number, deLaRed = false) {
  const red = redDe(quien);
  const clave = deLaRed && red ? claveRed(red) : claveDe(quien);
  await db`
    insert into frevi_bloqueos (organizacion_id, clave, motivo, hasta)
    values (frevi_org_actual(), ${clave}, ${motivo}, now() + make_interval(mins => ${minutos}))`;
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
  datos: {
    id: string;
    conversacionId: string;
    texto: string;
    origen: "faq" | "fijo" | "limite" | "guardada";
    motivo: string | null;
    guardadaId?: string | null;
  },
) {
  await db`
    insert into frevi_mensajes (id, organizacion_id, conversacion_id, rol, contenido, costo_usd, origen, motivo, guardada_id)
    values (${datos.id}, frevi_org_actual(), ${datos.conversacionId}, 'frevi', ${datos.texto}, 0,
            ${datos.origen}, ${datos.motivo}, ${datos.guardadaId ?? null})`;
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
