// Circuito de mejora de Frevi en la SAE (base de Frevi, dentro de conOrganizacion):
//
//   1. Cualquiera con rol marca una respuesta desde el chat: Bien, o Mal con el
//      motivo y, si la sabe, la respuesta correcta y de dónde sale.
//   2. Un editor la ve en la bandeja (/frevi/revision) y la convierte en una
//      pregunta frecuente propuesta y/o en una prueba, o la descarta.
//   3. Un aprobador aprueba la pregunta frecuente y publica una versión nueva.
//      La marca queda resuelta con el número de publicación.
//
// La validación de lo que llega del navegador está en validarMarca (pura, con pruebas).

import { descartarPorMensaje } from "./guardadas";
import { enmascararDatosPersonales } from "./privacidad";
import type { Db } from "./repo";

export type Resultado = "correcta" | "parcial" | "incorrecta";
import { TIPOS_PROBLEMA, type TipoProblema } from "./marcas";
export { TIPOS_PROBLEMA, type TipoProblema };

export interface Marca {
  mensajeId: string;
  resultado: Resultado;
  tipoProblema: TipoProblema | null;
  respuestaCorrecta: string | null;
  fuente: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function texto(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, max);
  // Lo escribe el equipo de la SAE: se dejan mails y teléfonos de las áreas.
  return t ? enmascararDatosPersonales(t, { contactos: false }) : null;
}

/** Revisa lo que manda el navegador. Lo que es texto libre se guarda con los datos personales tapados. */
export function validarMarca(entrada: Record<string, unknown>): { ok: true; marca: Marca } | { error: string } {
  if (typeof entrada.mensajeId !== "string" || !UUID.test(entrada.mensajeId)) {
    return { error: "No encontré esa respuesta." };
  }
  const resultado = entrada.resultado;
  if (resultado !== "correcta" && resultado !== "parcial" && resultado !== "incorrecta") {
    return { error: "Elegí si la respuesta está bien o mal." };
  }
  const tipo = entrada.tipoProblema;
  const tipoProblema = typeof tipo === "string" && tipo in TIPOS_PROBLEMA ? (tipo as TipoProblema) : null;
  if (resultado !== "correcta" && entrada.tipoProblema != null && !tipoProblema) {
    return { error: "Ese motivo no existe." };
  }
  return {
    ok: true,
    marca: {
      mensajeId: entrada.mensajeId,
      resultado,
      tipoProblema: resultado === "correcta" ? null : tipoProblema,
      respuestaCorrecta: resultado === "correcta" ? null : texto(entrada.respuestaCorrecta, 3000),
      fuente: resultado === "correcta" ? null : texto(entrada.fuente, 500),
    },
  };
}

/**
 * Guarda (o cambia) la marca de una persona sobre una respuesta de Frevi.
 * Una marca "correcta" queda resuelta; las otras entran pendientes a la bandeja.
 */
export async function guardarMarca(db: Db, usuarioId: string, m: Marca): Promise<boolean> {
  const [msj] = await db<{ id: string }[]>`
    select id from frevi_mensajes where id = ${m.mensajeId} and rol = 'frevi'`;
  if (!msj) return false;
  const estado = m.resultado === "correcta" ? "resuelta" : "pendiente";
  await db`
    insert into frevi_feedback (organizacion_id, mensaje_id, usuario_id, resultado, tipo_problema,
                                respuesta_correcta, fuente, estado)
    values (frevi_org_actual(), ${m.mensajeId}, ${usuarioId}, ${m.resultado}, ${m.tipoProblema},
            ${m.respuestaCorrecta}, ${m.fuente}, ${estado})
    on conflict (mensaje_id, usuario_id) where usuario_id is not null do update set
      resultado = excluded.resultado,
      tipo_problema = excluded.tipo_problema,
      respuesta_correcta = excluded.respuesta_correcta,
      fuente = excluded.fuente,
      -- Si un editor ya la está trabajando, sigue en curso; si no, toma el estado nuevo.
      estado = case when frevi_feedback.estado = 'en_curso' then 'en_curso' else excluded.estado end,
      actualizado_el = now()`;
  // Una respuesta marcada mal o a medias deja de servirse a los demás (lib/frevi/guardadas.ts).
  if (m.resultado !== "correcta") await descartarPorMensaje(db, m.mensajeId, "marca_equipo");
  return true;
}

export interface ItemBandeja {
  id: string;
  mensajeId: string;
  pregunta: string | null;
  respuesta: string;
  origen: string;
  resultado: Resultado;
  tipoProblema: TipoProblema | null;
  respuestaCorrecta: string | null;
  fuente: string | null;
  estado: string;
  usuarioId: string | null;
  faqId: string | null;
  pruebaId: string | null;
  creadoEl: Date;
}

/** Marcas abiertas (pendientes y en curso), las más nuevas primero. */
export async function bandeja(db: Db, limite = 50): Promise<ItemBandeja[]> {
  return db<ItemBandeja[]>`
    select f.id, f.mensaje_id as "mensajeId",
           (select e.contenido from frevi_mensajes e
             where e.conversacion_id = m.conversacion_id and e.rol = 'estudiante' and e.creado_el <= m.creado_el
             order by e.creado_el desc limit 1) as pregunta,
           m.contenido as respuesta, m.origen,
           f.resultado, f.tipo_problema as "tipoProblema", f.respuesta_correcta as "respuestaCorrecta",
           f.fuente, f.estado, f.usuario_id as "usuarioId", f.faq_id as "faqId", f.prueba_id as "pruebaId",
           f.creado_el as "creadoEl"
    from frevi_feedback f
    join frevi_mensajes m on m.id = f.mensaje_id
    -- Las marcas de alumnos no entran una por una: suman al grupo en Señales.
    where f.estado in ('pendiente', 'en_curso') and f.origen = 'equipo'
    order by f.creado_el desc
    limit ${limite}`;
}

export interface Resumen {
  preguntas: number;
  porModelo: number;
  porFaq: number;
  porFiltro: number;
  frenadasPorTope: number;
  costoUsd: number;
  marcasBien: number;
  marcasMal: number;
  pendientes: number;
  inyecciones: number;
  bloqueosActivos: number;
  /** Respuestas en las que Frevi dijo que no tenía el dato. */
  sinDato: number;
  /** Señales automáticas sin revisar (sin dato, reformuladas y Mal de alumnos). */
  senalesAbiertas: number;
  /** Marcas de alumnos en el chat público (etapa 4). */
  alumnosBien: number;
  alumnosMal: number;
}

/** Números de los últimos `dias` días para la cabecera de la bandeja. */
export async function resumen(db: Db, dias = 7): Promise<Resumen> {
  const [r] = await db<Resumen[]>`
    with m as (
      select * from frevi_mensajes where creado_el > now() - make_interval(days => ${dias})
    ), f as (
      select * from frevi_feedback where creado_el > now() - make_interval(days => ${dias}) and origen = 'equipo'
    ), a as (
      select * from frevi_feedback where creado_el > now() - make_interval(days => ${dias}) and origen = 'alumno'
    )
    select
      (select count(*) from m where rol = 'estudiante')::int as preguntas,
      (select count(*) from m where rol = 'frevi' and origen = 'modelo' and coalesce(motivo, '') <> 'precarga')::int as "porModelo",
      (select count(*) from m where rol = 'frevi' and origen = 'faq')::int as "porFaq",
      (select count(*) from m where rol = 'frevi' and origen = 'fijo')::int as "porFiltro",
      (select count(*) from m where rol = 'frevi' and origen = 'limite')::int as "frenadasPorTope",
      (select coalesce(sum(costo_usd), 0) from m)::float8 as "costoUsd",
      (select count(*) from f where resultado = 'correcta')::int as "marcasBien",
      (select count(*) from f where resultado <> 'correcta')::int as "marcasMal",
      (select count(*) from frevi_feedback where estado in ('pendiente', 'en_curso') and origen = 'equipo')::int as pendientes,
      (select count(*) from a where resultado = 'correcta')::int as "alumnosBien",
      (select count(*) from a where resultado <> 'correcta')::int as "alumnosMal",
      (select count(*) from m where motivo = 'inyeccion')::int as inyecciones,
      (select count(*) from frevi_bloqueos where hasta > now())::int as "bloqueosActivos",
      (select count(*) from m where rol = 'frevi' and sin_dato)::int as "sinDato",
      (select count(*) from frevi_senales where estado = 'abierta')::int as "senalesAbiertas"`;
  return r;
}

/**
 * Convierte una marca en una pregunta frecuente PROPUESTA (estado borrador).
 * Si ya existe la misma pregunta en ese tema, se actualiza su respuesta y vuelve a borrador.
 */
export async function proponerFaq(
  db: Db,
  feedbackId: string,
  datos: { tema: string; pregunta: string; respuesta: string; fuente: string | null },
): Promise<string> {
  const faqId = await faqBorrador(db, datos);
  await db`
    update frevi_feedback set faq_id = ${faqId}, estado = 'en_curso', actualizado_el = now()
    where id = ${feedbackId}`;
  return faqId;
}

/**
 * Crea la pregunta frecuente en borrador, o si ya existe la misma pregunta en
 * ese tema le cambia la respuesta y la vuelve a borrador.
 */
export async function faqBorrador(
  db: Db,
  datos: { tema: string; pregunta: string; respuesta: string; fuente: string | null; variantes?: string[] },
): Promise<string> {
  const variantes = datos.variantes ?? [];
  const [faq] = await db<{ id: string }[]>`
    insert into frevi_faq (organizacion_id, tema, pregunta, variantes, respuesta_md, fuente, estado)
    values (frevi_org_actual(), ${datos.tema}, ${datos.pregunta}, ${variantes}::text[], ${datos.respuesta}, ${datos.fuente}, 'borrador')
    on conflict (organizacion_id, tema, pregunta) do update set
      variantes = (select coalesce(array_agg(distinct v), '{}') from unnest(frevi_faq.variantes || excluded.variantes) v),
      respuesta_md = excluded.respuesta_md,
      fuente = excluded.fuente,
      estado = 'borrador',
      aprobado_por = null,
      aprobado_el = null,
      actualizado_el = now()
    returning id`;
  return faq.id;
}

/** Suma la pregunta al set de pruebas, para que no vuelva a fallar sin que nadie se entere. */
export async function agregarPrueba(
  db: Db,
  feedbackId: string,
  datos: { tema: string; pregunta: string; debeDecir: string; noDebe: string },
): Promise<string> {
  const [p] = await db<{ id: string }[]>`
    insert into frevi_pruebas (organizacion_id, codigo, tema, pregunta, debe_decir, no_debe)
    values (
      frevi_org_actual(),
      'M' || lpad(((select count(*) from frevi_pruebas where codigo like 'M%') + 1)::text, 3, '0'),
      ${datos.tema}, ${datos.pregunta}, ${datos.debeDecir}, ${datos.noDebe})
    returning id`;
  await db`
    update frevi_feedback set prueba_id = ${p.id}, estado = 'en_curso', actualizado_el = now()
    where id = ${feedbackId}`;
  return p.id;
}

export async function cambiarEstadoMarca(
  db: Db,
  feedbackId: string,
  estado: "descartada" | "resuelta" | "pendiente",
  usuarioId: string,
) {
  await db`
    update frevi_feedback set
      estado = ${estado},
      resuelto_por = case when ${estado} in ('descartada', 'resuelta') then ${usuarioId}::uuid end,
      resuelto_el = case when ${estado} in ('descartada', 'resuelta') then now() end,
      actualizado_el = now()
    where id = ${feedbackId}`;
}

export interface FaqPorAprobar {
  id: string;
  tema: string;
  pregunta: string;
  respuesta: string | null;
  fuente: string | null;
}

export async function faqsPorAprobar(db: Db): Promise<FaqPorAprobar[]> {
  return db<FaqPorAprobar[]>`
    select id, tema, pregunta, respuesta_md as respuesta, fuente
    from frevi_faq where estado = 'borrador' and respuesta_md is not null
    order by actualizado_el desc limit 50`;
}

export async function aprobarFaq(db: Db, faqId: string, usuarioId: string) {
  await db`
    update frevi_faq set estado = 'aprobada', aprobado_por = ${usuarioId}, aprobado_el = now(), actualizado_el = now()
    where id = ${faqId} and estado = 'borrador'`;
  // Cada ficha aprobada queda con su prueba, para que un cambio posterior no la rompa sin aviso.
  await asegurarPruebaDeFicha(db, faqId);
}

/** Después de publicar: las marcas que esperaban una pregunta frecuente ya aprobada quedan resueltas. */
export async function resolverMarcasPublicadas(db: Db, numeroPublicacion: number, usuarioId: string) {
  await db`
    update frevi_feedback f set
      estado = 'resuelta',
      resuelto_por = ${usuarioId},
      resuelto_el = now(),
      resuelto_en_publicacion = (select id from frevi_publicaciones where numero = ${numeroPublicacion}),
      actualizado_el = now()
    from frevi_faq q
    where f.faq_id = q.id and q.estado = 'aprobada' and f.estado = 'en_curso'`;
}

/** Marca de esta persona sobre una respuesta y la pregunta del estudiante que la originó. */
export async function marcaConPregunta(
  db: Db,
  mensajeId: string,
  usuarioId: string,
): Promise<{ feedbackId: string; pregunta: string | null } | null> {
  const [f] = await db<{ feedbackId: string; pregunta: string | null }[]>`
    select f.id as "feedbackId",
           (select e.contenido from frevi_mensajes e
             where e.conversacion_id = m.conversacion_id and e.rol = 'estudiante' and e.creado_el <= m.creado_el
             order by e.creado_el desc limit 1) as pregunta
    from frevi_feedback f
    join frevi_mensajes m on m.id = f.mensaje_id
    where f.mensaje_id = ${mensajeId} and f.usuario_id = ${usuarioId}`;
  return f ?? null;
}

/**
 * Cada ficha aprobada tiene su prueba (código C###): la misma pregunta, y lo
 * que debe decir es lo que dice la ficha. Si la ficha cambia, la prueba se
 * actualiza; si alguien la desactivó, sigue desactivada.
 */
export async function asegurarPruebaDeFicha(db: Db, faqId: string) {
  await db`
    insert into frevi_pruebas (organizacion_id, codigo, tema, pregunta, debe_decir, no_debe, faq_id)
    select frevi_org_actual(),
           'C' || lpad((coalesce((select max(substring(codigo from 2)::int) from frevi_pruebas where codigo ~ '^C[0-9]+$'), 0) + 1)::text, 3, '0'),
           f.tema, f.pregunta,
           'Los datos de esta ficha aprobada: ' || left(f.respuesta_md, 1500), '', f.id
    from frevi_faq f where f.id = ${faqId} and f.estado = 'aprobada'
    on conflict (faq_id) where faq_id is not null do update set
      tema = excluded.tema, pregunta = excluded.pregunta, debe_decir = excluded.debe_decir`;
}
