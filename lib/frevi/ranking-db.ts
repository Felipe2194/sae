// Ranking semanal en la base de Frevi (etapa 2). Corre dentro de conOrganizacion().
// La agrupación de preguntas parecidas es pura y está en ranking.ts.

import type { Db } from "./repo";
import { armarRanking, limpiarVariante, type FichaExistente, type FilaClave, type GrupoRanking } from "./ranking";
import { claveComparacion } from "./normalizar";

// Respuestas fijas que no cuentan como pregunta de la facultad (saludos,
// gracias, intentos de inyección, temas ajenos) ni la repetida tal cual.
const MOTIVOS_FUERA = ["saludo", "agradecimiento", "inyeccion", "fuera_de_tema", "vacia", "larga", "repetida"];

/** Preguntas de los últimos `dias` días sumadas por clave, con lo que pasó con su respuesta. */
export async function preguntasDeLaSemana(db: Db, dias = 7): Promise<FilaClave[]> {
  return db<FilaClave[]>`
    select q.clave,
           (array_agg(q.contenido order by q.creado_el desc))[1] as pregunta,
           count(*)::int as veces,
           (count(*) filter (where r.sin_dato))::int as "sinDato",
           coalesce(sum(r.mal), 0)::int as mal,
           (count(*) filter (where r.origen = 'faq'))::int as "porFaq"
    from frevi_mensajes q
    left join lateral (
      select m.sin_dato, m.origen, m.motivo,
             (select count(*) from frevi_feedback f where f.mensaje_id = m.id and f.resultado <> 'correcta') as mal
      from frevi_mensajes m
      where m.conversacion_id = q.conversacion_id and m.rol = 'frevi' and m.creado_el >= q.creado_el
      order by m.creado_el asc
      limit 1
    ) r on true
    where q.rol = 'estudiante'
      and q.clave is not null
      and q.creado_el > now() - make_interval(days => ${dias})
      and coalesce(r.motivo, '') not in ${db(MOTIVOS_FUERA)}
    group by q.clave
    order by veces desc
    limit 500`;
}

/** Fichas vivas (no archivadas), para saber si un grupo ya tiene la suya. */
export async function fichasParaRanking(db: Db): Promise<FichaExistente[]> {
  return db<FichaExistente[]>`
    select id, tema, pregunta, estado, variantes, variantes_propuestas as "variantesPropuestas"
    from frevi_faq
    where estado in ('borrador', 'pendiente', 'aprobada')`;
}

export async function rankingSemanal(db: Db, dias = 7): Promise<GrupoRanking[]> {
  const [filas, fichas] = await Promise.all([preguntasDeLaSemana(db, dias), fichasParaRanking(db)]);
  return armarRanking(filas, fichas);
}

/**
 * Suma formas de preguntar como variantes PROPUESTAS de una ficha. La ficha no
 * cambia de estado: las variantes llegan al chat cuando un aprobador las
 * aprueba y se publica. Devuelve cuántas eran nuevas.
 */
export async function proponerVariantes(db: Db, faqId: string, variantes: string[]): Promise<number> {
  const [f] = await db<{ pregunta: string; variantes: string[]; propuestas: string[] }[]>`
    select pregunta, variantes, variantes_propuestas as propuestas from frevi_faq where id = ${faqId} for update`;
  if (!f) return -1;
  const ya = new Set([f.pregunta, ...f.variantes, ...f.propuestas].map(claveComparacion));
  const nuevas: string[] = [];
  for (const v of variantes.map(limpiarVariante)) {
    const c = claveComparacion(v);
    if (!c || ya.has(c)) continue;
    ya.add(c);
    nuevas.push(v);
  }
  if (!nuevas.length) return 0;
  await db`
    update frevi_faq set variantes_propuestas = ${[...f.propuestas, ...nuevas].slice(0, 40)}::text[], actualizado_el = now()
    where id = ${faqId}`;
  return nuevas.length;
}

export interface VariantesPorAprobar {
  id: string;
  tema: string;
  pregunta: string;
  estado: string;
  variantes: string[];
  propuestas: string[];
}

export async function variantesPorAprobar(db: Db): Promise<VariantesPorAprobar[]> {
  return db<VariantesPorAprobar[]>`
    select id, tema, pregunta, estado, variantes, variantes_propuestas as propuestas
    from frevi_faq
    where cardinality(variantes_propuestas) > 0 and estado <> 'archivada'
    order by actualizado_el desc
    limit 50`;
}

/** Aprueba las variantes propuestas: pasan a variantes y llegan al chat con la próxima publicación. */
export async function aprobarVariantes(db: Db, faqId: string, usuarioId: string) {
  await db`
    update frevi_faq set
      variantes = (select coalesce(array_agg(v order by o), '{}') from (
        select distinct on (v) v, o from unnest(variantes || variantes_propuestas) with ordinality as t(v, o) order by v, o
      ) u),
      variantes_propuestas = '{}',
      aprobado_por = case when estado = 'aprobada' then ${usuarioId}::uuid else aprobado_por end,
      actualizado_el = now()
    where id = ${faqId}`;
}

export async function descartarVariantes(db: Db, faqId: string) {
  await db`update frevi_faq set variantes_propuestas = '{}', actualizado_el = now() where id = ${faqId}`;
}
