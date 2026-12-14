// Acceso a la base (postgres.js). Todas las funciones reciben `db`, que tiene que ser
// la conexión o transacción que SAE abre con withUser(): así corren con la
// organización del usuario y las políticas RLS de la migración 057 filtran solas.
// El organizacion_id de lo que se inserta sale de frevi_org_actual() (ver migración).

import type postgres from "postgres";
import { armarBaseMd, type DocumentoBase, type FaqBase } from "./base";
import { MAX_MENSAJES_HISTORIAL } from "./modelo";
import type { MensajeHistorial } from "./pedido";
import type { ResultadoChat } from "./chat";

export type Db = postgres.Sql | postgres.TransactionSql;
export type Modo = "publicada" | "borrador";

export interface ContenidoFrevi {
  instrucciones: string;
  baseMd: string;
  publicacionId: string | null;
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
    select distinct on (d.id) d.slug, d.titulo, d.estado, v.contenido_md
    from frevi_documentos d
    join frevi_documento_versiones v on v.documento_id = d.id
    where v.estado in ${db(estadosVersion)}
    order by d.id, v.numero desc`;

  const faqs = await db<FaqBase[]>`
    select tema, pregunta, variantes, respuesta_md, fuente, pendiente, estado
    from frevi_faq
    where estado in ${db(estadosFaq)}`;

  return { instrucciones: instr.contenido, baseMd: armarBaseMd(documentos, faqs), publicacionId: null };
}

export async function cargarContenido(db: Db, modo: Modo): Promise<ContenidoFrevi | null> {
  return modo === "publicada" ? contenidoPublicado(db) : contenidoActual(db);
}

export async function crearConversacion(
  db: Db,
  datos: { usuarioId: string | null; canal: "prueba" | "publico"; modo: Modo; publicacionId: string | null },
): Promise<string> {
  const [c] = await db<{ id: string }[]>`
    insert into frevi_conversaciones (organizacion_id, canal, modo, usuario_id, publicacion_id)
    values (frevi_org_actual(), ${datos.canal}, ${datos.modo}, ${datos.usuarioId}, ${datos.publicacionId})
    returning id`;
  return c.id;
}

/** Devuelve la conversación si existe y es del usuario (o null). */
export async function buscarConversacion(
  db: Db,
  id: string,
  usuarioId: string,
): Promise<{ id: string; modo: Modo } | null> {
  const [c] = await db<{ id: string; modo: Modo }[]>`
    select id, modo from frevi_conversaciones
    where id = ${id} and usuario_id = ${usuarioId}`;
  return c ?? null;
}

export async function historial(db: Db, conversacionId: string): Promise<MensajeHistorial[]> {
  const filas = await db<MensajeHistorial[]>`
    select rol, contenido from (
      select rol, contenido, creado_el from frevi_mensajes
      where conversacion_id = ${conversacionId}
      order by creado_el desc
      limit ${MAX_MENSAJES_HISTORIAL}
    ) ultimos
    order by creado_el asc`;
  return filas;
}

/** Guarda la pregunta ya enmascarada (nunca el texto original con datos personales). */
export async function guardarPregunta(db: Db, conversacionId: string, preguntaEnmascarada: string) {
  await db`
    insert into frevi_mensajes (organizacion_id, conversacion_id, rol, contenido)
    values (frevi_org_actual(), ${conversacionId}, 'estudiante', ${preguntaEnmascarada})`;
}

export async function guardarRespuesta(db: Db, conversacionId: string, modelo: string, r: ResultadoChat) {
  const [m] = await db<{ id: string }[]>`
    insert into frevi_mensajes (
      organizacion_id, conversacion_id, rol, contenido, modelo, stop_reason,
      tokens_entrada, tokens_cache_escritura, tokens_cache_lectura, tokens_salida, costo_usd)
    values (
      frevi_org_actual(), ${conversacionId}, 'frevi', ${r.texto}, ${modelo}, ${r.stopReason},
      ${r.uso.input_tokens}, ${r.uso.cache_creation_input_tokens ?? 0},
      ${r.uso.cache_read_input_tokens ?? 0}, ${r.uso.output_tokens}, ${r.costoUsd})
    returning id`;
  return m.id;
}

/** Rol de Frevi del usuario en su organización (null si no tiene). */
export async function rolFrevi(db: Db, usuarioId: string): Promise<string | null> {
  const [r] = await db<{ rol: string }[]>`
    select rol from frevi_roles where usuario_id = ${usuarioId}`;
  return r?.rol ?? null;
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
  return p.numero;
}

/** Preguntas que hizo el usuario en la última hora (para el límite de uso). */
export async function preguntasUltimaHora(db: Db, usuarioId: string): Promise<number> {
  const [r] = await db<{ n: number }[]>`
    select count(*)::int as n
    from frevi_mensajes m
    join frevi_conversaciones c on c.id = m.conversacion_id
    where c.usuario_id = ${usuarioId}
      and m.rol = 'estudiante'
      and m.creado_el > now() - interval '1 hour'`;
  return r.n;
}
