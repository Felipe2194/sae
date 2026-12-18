// Señales automáticas en la base de Frevi (etapa 1). Todo corre dentro de
// conOrganizacion(), así que RLS filtra por organización. La lógica pura (qué
// cuenta como "sin dato" o como reformulación) está en senales.ts.

import type { Db } from "./repo";
import type { RespuestaAnterior, TipoSenal } from "./senales";

export interface UltimaRespuesta extends RespuestaAnterior {
  clave: string | null;
}

/** La última respuesta de Frevi en la conversación, con la pregunta que la originó. */
export async function ultimaRespuesta(db: Db, conversacionId: string): Promise<UltimaRespuesta | null> {
  const [r] = await db<UltimaRespuesta[]>`
    select m.id, m.origen, m.creado_el as "creadoEl", q.contenido as pregunta, q.clave
    from frevi_mensajes m
    left join lateral (
      select e.contenido, e.clave from frevi_mensajes e
      where e.conversacion_id = m.conversacion_id and e.rol = 'estudiante' and e.creado_el <= m.creado_el
      order by e.creado_el desc
      limit 1
    ) q on true
    where m.conversacion_id = ${conversacionId} and m.rol = 'frevi' and m.contenido <> ''
    order by m.creado_el desc
    limit 1`;
  return r ?? null;
}

/** Guarda una señal. Una respuesta tiene a lo sumo una señal de cada tipo. */
export async function registrarSenal(
  db: Db,
  s: { mensajeId: string; tipo: TipoSenal; clave: string | null; detalle?: string | null },
) {
  if (!s.clave) return;
  await db`
    insert into frevi_senales (organizacion_id, mensaje_id, tipo, clave, detalle)
    values (frevi_org_actual(), ${s.mensajeId}, ${s.tipo}, ${s.clave}, ${s.detalle?.slice(0, 800) ?? null})
    on conflict (mensaje_id, tipo) do nothing`;
}

export interface GrupoSenales {
  clave: string;
  total: number;
  sinDato: number;
  reformuladas: number;
  /** Respuestas marcadas Mal por alumnos en el chat público (etapa 4). */
  alumnos: number;
  /** Algún alumno dijo que el dato estaba viejo. */
  datoViejo: boolean;
  ultima: Date;
  /** La última pregunta del grupo tal como la escribió el estudiante (enmascarada). */
  pregunta: string | null;
  /** Lo que respondió Frevi la última vez. */
  respuesta: string;
  /** Otras formas en que volvieron a preguntar (reformulaciones). */
  otrasFormas: string[];
}

/** Señales abiertas agrupadas por la clave de la pregunta, las más repetidas primero. */
export async function senalesAbiertas(db: Db, limite = 40): Promise<GrupoSenales[]> {
  return db<GrupoSenales[]>`
    with g as (
      select clave,
             count(*)::int as total,
             (count(*) filter (where tipo = 'sin_dato'))::int as "sinDato",
             (count(*) filter (where tipo = 'reformulada'))::int as reformuladas,
             (count(*) filter (where tipo = 'alumno'))::int as alumnos,
             bool_or(tipo = 'alumno' and detalle = 'dato_viejo') as "datoViejo",
             max(creado_el) as ultima,
             coalesce(
               (array_agg(distinct detalle) filter (where detalle is not null and tipo = 'reformulada'))[1:5],
               '{}'
             ) as "otrasFormas"
      from frevi_senales
      where estado = 'abierta'
      group by clave
      -- Un Mal suelto de un alumno no alcanza: el grupo aparece con 2 Mal, con un
      -- dato viejo o con alguna señal automática.
      having count(*) filter (where tipo <> 'alumno') > 0
          or count(*) filter (where tipo = 'alumno') >= 2
          or bool_or(tipo = 'alumno' and detalle = 'dato_viejo')
    )
    select g.*, ult.pregunta, ult.respuesta
    from g
    cross join lateral (
      select m.contenido as respuesta,
             (select e.contenido from frevi_mensajes e
               where e.conversacion_id = m.conversacion_id and e.rol = 'estudiante' and e.creado_el <= m.creado_el
               order by e.creado_el desc limit 1) as pregunta
      from frevi_senales s
      join frevi_mensajes m on m.id = s.mensaje_id
      where s.clave = g.clave and s.estado = 'abierta'
      -- Señales de una misma transacción tienen la misma hora (now()): el desempate
      -- por la respuesta deja siempre la más nueva (antes salía una al azar).
      order by s.creado_el desc, m.creado_el desc
      limit 1
    ) ult
    order by g.total desc, g.ultima desc
    limit ${limite}`;
}

/** Cierra las señales abiertas de una clave: vistas (con la ficha que se creó) o descartadas. */
export async function cerrarSenales(
  db: Db,
  clave: string,
  estado: "vista" | "descartada",
  usuarioId: string,
  faqId: string | null = null,
): Promise<number> {
  const filas = await db`
    update frevi_senales set
      estado = ${estado},
      faq_id = coalesce(${faqId}::uuid, faq_id),
      revisado_por = ${usuarioId},
      revisado_el = now()
    where clave = ${clave} and estado = 'abierta'`;
  return filas.count;
}
