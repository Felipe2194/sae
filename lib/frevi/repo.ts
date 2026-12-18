// Acceso a la base de Frevi (Supabase, postgres.js). Todas las funciones reciben
// `db`, la transacción que abre conOrganizacion() (lib/frevi/db-frevi.ts): así
// corren como frevi_app con la organización fijada y las políticas RLS de
// db/frevi/001_frevi.sql filtran solas. El organizacion_id de lo que se inserta
// sale de frevi_org_actual().

import type postgres from "postgres";
import { armarBaseMd, type DocumentoBase, type FaqBase } from "./base";
import { MAX_MENSAJES_HISTORIAL } from "./modelo";
import type { MensajeHistorial } from "./pedido";
import type { ResultadoChat } from "./chat";
import { claveComparacion } from "./normalizar";
import { FACULTAD_INICIAL } from "./facultad";
import { perfilDe, PERFILES_BASE } from "./facultades";
import { perfilAMd, textosDePerfil, type PerfilFacultad, type TextosFacultad } from "./perfil";

export type Db = postgres.Sql | postgres.TransactionSql;
export type Modo = "publicada" | "borrador";

export interface ContenidoFrevi {
  instrucciones: string;
  baseMd: string;
  publicacionId: string | null;
}

/**
 * Facultad de la organización fijada y su perfil (archivo + tabla). Lo usan
 * la base (bloque del perfil) y las respuestas fijas (nombre y contacto).
 */
export async function perfilActual(db: Db): Promise<{ perfil: PerfilFacultad; errores: string[] }> {
  const [f] = await db<{ codigo: string; nombre: string; siglas: string; datos: unknown }[]>`
    select f.codigo, f.nombre, f.siglas, p.datos
    from frevi_facultades f
    left join frevi_facultad_perfil p on p.facultad = f.codigo
    where f.codigo = frevi_facultad_actual()`;
  if (!f) return { perfil: structuredClone(PERFILES_BASE[FACULTAD_INICIAL]), errores: [] };
  return perfilDe(f, f.datos);
}

export async function textosActuales(db: Db): Promise<TextosFacultad> {
  return textosDePerfil((await perfilActual(db)).perfil);
}

/** Lo que lee el chat en modo "publicada": la última publicación aprobada, tal cual se guardó. */
export async function contenidoPublicado(db: Db): Promise<ContenidoFrevi | null> {
  const [p] = await db<{ id: string; instrucciones: string; base_md: string }[]>`
    select id, instrucciones, base_md
    from frevi_publicaciones
    order by numero desc
    limit 1`;
  return p ? { instrucciones: p.instrucciones, baseMd: p.base_md, publicacionId: p.id } : null;
}

/**
 * Contenido vivo de la base.
 * - Modo "borrador" (para probar cambios): la última versión no rechazada de cada cosa.
 * - soloAprobado (para publicar): solo versiones, preguntas e instrucciones aprobadas.
 *
 * Qué entra (varias facultades, db/frevi/007): lo propio de la organización
 * (RLS) más lo APROBADO de rectorado que aplica a su facultad y cargó otra
 * organización (frevi_compartido_*), y el perfil de la facultad al principio.
 * Nunca lo de otra facultad.
 */
export async function contenidoActual(db: Db, soloAprobado = false): Promise<ContenidoFrevi | null> {
  const estadosVersion = soloAprobado ? ["aprobada"] : ["propuesta", "aprobada"];
  const estadosFaq = soloAprobado ? ["aprobada"] : ["borrador", "pendiente", "aprobada"];

  const [instr] = await db<{ contenido: string }[]>`
    select contenido from frevi_instrucciones
    where estado in ${db(estadosVersion)}
    order by version desc
    limit 1`;
  if (!instr) return null;

  const documentos = await db<DocumentoBase[]>`
    select distinct on (d.id) d.slug, d.titulo, d.estado, v.contenido_md, d.emisor, d.alcance
    from frevi_documentos d
    join frevi_documento_versiones v on v.documento_id = d.id
    where v.estado in ${db(estadosVersion)}
    order by d.id, v.numero desc`;
  const documentosRectorado = await db<DocumentoBase[]>`
    select slug, titulo, estado, contenido_md, emisor, alcance from frevi_compartido_documentos()`;

  const faqs = await db<FaqBase[]>`
    select tema, pregunta, variantes, respuesta_md, fuente, pendiente, estado, emisor, alcance
    from frevi_faq
    where estado in ${db(estadosFaq)}`;
  const faqsRectorado = await db<FaqBase[]>`
    select tema, pregunta, variantes, respuesta_md, fuente, pendiente, estado, emisor, alcance
    from frevi_compartido_faq()`;

  const { perfil } = await perfilActual(db);
  return {
    instrucciones: instr.contenido,
    baseMd: armarBaseMd(
      [...documentos, ...documentosRectorado],
      [...faqs, ...faqsRectorado],
      perfilAMd(perfil, soloAprobado),
    ),
    publicacionId: null,
  };
}

export async function cargarContenido(db: Db, modo: Modo): Promise<ContenidoFrevi | null> {
  return modo === "publicada" ? contenidoPublicado(db) : contenidoActual(db);
}

export async function crearConversacion(
  db: Db,
  datos: {
    usuarioId: string | null;
    /** "precarga": la de la precarga de la mañana (lib/frevi/precarga.ts), sin usuario ni huella. */
    canal: "prueba" | "publico" | "precarga";
    modo: Modo;
    publicacionId: string | null;
    huella?: string | null;
    red?: string | null;
  },
): Promise<string> {
  const [c] = await db<{ id: string }[]>`
    insert into frevi_conversaciones (organizacion_id, canal, modo, usuario_id, publicacion_id, huella, red)
    values (frevi_org_actual(), ${datos.canal}, ${datos.modo}, ${datos.usuarioId}, ${datos.publicacionId},
            ${datos.huella ?? null}, ${datos.red ?? null})
    returning id`;
  return c.id;
}

/** Devuelve la conversación si existe y es de quien pregunta (o null). */
export async function buscarConversacion(
  db: Db,
  id: string,
  quien: { usuarioId: string } | { huella: string },
): Promise<{ id: string; modo: Modo } | null> {
  const deQuien =
    "usuarioId" in quien ? db`usuario_id = ${quien.usuarioId}` : db`huella = ${quien.huella} and canal = 'publico'`;
  const [c] = await db<{ id: string; modo: Modo }[]>`
    select id, modo from frevi_conversaciones
    where id = ${id} and ${deQuien}`;
  return c ?? null;
}

export async function historial(db: Db, conversacionId: string): Promise<MensajeHistorial[]> {
  const filas = await db<MensajeHistorial[]>`
    select rol, contenido from (
      select rol, contenido, creado_el from frevi_mensajes
      where conversacion_id = ${conversacionId}
        -- Sin filas vacías: una reserva de respuesta que nunca se completó
        -- (conexión cortada) no puede ir al modelo como un turno en blanco.
        and contenido <> ''
      order by creado_el desc
      limit ${MAX_MENSAJES_HISTORIAL}
    ) ultimos
    order by creado_el asc`;
  return filas;
}

/**
 * Guarda la pregunta ya enmascarada (nunca el texto original con datos
 * personales) y su clave para agrupar: sin tildes, signos ni muletillas.
 */
export async function guardarPregunta(db: Db, conversacionId: string, preguntaEnmascarada: string) {
  const clave = claveComparacion(preguntaEnmascarada).slice(0, 300) || null;
  await db`
    insert into frevi_mensajes (organizacion_id, conversacion_id, rol, contenido, clave)
    values (frevi_org_actual(), ${conversacionId}, 'estudiante', ${preguntaEnmascarada}, ${clave})`;
}

/**
 * Guarda la respuesta del modelo. `id` se genera antes de llamar al modelo para
 * mandárselo al navegador en un encabezado: así el equipo puede marcar la
 * respuesta apenas termina de llegar. Si ya existe una fila con ese id (la
 * reserva de gasto que se hizo antes de llamar al modelo, ver
 * lib/frevi/uso.ts), la pisa con el texto y el costo real en lugar de duplicarla.
 */
export async function guardarRespuesta(db: Db, conversacionId: string, modelo: string, r: ResultadoChat, id?: string) {
  const [m] = await db<{ id: string }[]>`
    insert into frevi_mensajes (
      id, organizacion_id, conversacion_id, rol, contenido, modelo, stop_reason,
      tokens_entrada, tokens_cache_escritura, tokens_cache_lectura, tokens_salida, costo_usd, origen, motivo, sin_dato)
    values (
      coalesce(${id ?? null}::uuid, gen_random_uuid()), frevi_org_actual(), ${conversacionId}, 'frevi', ${r.texto},
      ${modelo}, ${r.stopReason},
      ${r.uso.input_tokens}, ${r.uso.cache_creation_input_tokens ?? 0},
      ${r.uso.cache_read_input_tokens ?? 0}, ${r.uso.output_tokens}, ${r.costoUsd}, 'modelo', null, ${r.sinDato ?? false})
    on conflict (id) do update set
      contenido = excluded.contenido, modelo = excluded.modelo, stop_reason = excluded.stop_reason,
      tokens_entrada = excluded.tokens_entrada, tokens_cache_escritura = excluded.tokens_cache_escritura,
      tokens_cache_lectura = excluded.tokens_cache_lectura, tokens_salida = excluded.tokens_salida,
      costo_usd = excluded.costo_usd, origen = 'modelo', motivo = null, sin_dato = excluded.sin_dato
    returning id`;
  return m.id;
}

/**
 * Cuánto tardó la respuesta del modelo: hasta el primer texto que vio el
 * estudiante y en total (migración 008). Con esto se mide el antes y el
 * después de cada mejora (db/frevi/medir.ts).
 */
export async function guardarTiempos(db: Db, id: string, t: { msPrimerTexto: number | null; msTotal: number }) {
  await db`
    update frevi_mensajes set ms_primer_texto = ${t.msPrimerTexto}, ms_total = ${t.msTotal}
    where id = ${id}`;
}

/**
 * Publica: congela lo APROBADO (instrucciones, versiones de documentos y preguntas
 * frecuentes) en una publicación nueva. Solo debería llamarlo alguien con rol
 * aprobador o admin, y después de correr las pruebas.
 */
export async function publicar(db: Db, usuarioId: string, nota: string | null = null): Promise<number> {
  const contenido = await contenidoActual(db, true);
  if (!contenido) throw new Error("No hay instrucciones aprobadas para publicar.");
  const [instr] = await db<{ id: string }[]>`
    select id from frevi_instrucciones where estado = 'aprobada' order by version desc limit 1`;
  const [p] = await db<{ id: string; numero: number }[]>`
    insert into frevi_publicaciones (organizacion_id, numero, instrucciones_id, instrucciones, base_md, publicado_por, nota)
    values (
      frevi_org_actual(),
      (select coalesce(max(numero), 0) + 1 from frevi_publicaciones),
      ${instr.id}, ${contenido.instrucciones}, ${contenido.baseMd}, ${usuarioId}, ${nota})
    returning id, numero`;
  await db`
    insert into frevi_publicacion_items (publicacion_id, organizacion_id, documento_version_id)
    select distinct on (v.documento_id) ${p.id}::uuid, frevi_org_actual(), v.id
    from frevi_documento_versiones v
    where v.estado = 'aprobada'
    order by v.documento_id, v.numero desc`;
  await db`
    insert into frevi_publicacion_items (publicacion_id, organizacion_id, faq_id)
    select ${p.id}::uuid, frevi_org_actual(), f.id from frevi_faq f where f.estado = 'aprobada'`;
  // Lo de rectorado que entró en esta publicación, para saber de dónde salió cada dato.
  await db`
    insert into frevi_publicacion_items (publicacion_id, organizacion_id, documento_version_id)
    select ${p.id}::uuid, frevi_org_actual(), c.version_id from frevi_compartido_documentos() c`;
  await db`
    insert into frevi_publicacion_items (publicacion_id, organizacion_id, faq_id)
    select ${p.id}::uuid, frevi_org_actual(), c.id from frevi_compartido_faq() c`;
  return p.numero;
}
