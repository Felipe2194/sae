// Lectura y escritura de la base para "Actualizar un dato" (ver cambios.ts).
// Todo dentro de conOrganizacion: las políticas filtran por organización.

import { asegurarPruebaDeFicha } from "./revision";
import type { BaseEditable, EdicionAplicada, NuevaFaq } from "./cambios";
import type { Db } from "./repo";

/** Lo último de cada documento (aprobado o propuesto) y las preguntas frecuentes con respuesta. */
export async function cargarBaseEditable(db: Db): Promise<BaseEditable> {
  const documentos = await db<{ id: string; slug: string; titulo: string; contenido: string; estado: string }[]>`
    select distinct on (d.id) d.id, d.slug, d.titulo, v.contenido_md as contenido, v.estado
    from frevi_documentos d
    join frevi_documento_versiones v on v.documento_id = d.id
    where v.estado in ('propuesta', 'aprobada')
    order by d.id, v.numero desc`;
  const faqs = await db<{ id: string; tema: string; pregunta: string; respuesta: string }[]>`
    select id, tema, pregunta, respuesta_md as respuesta
    from frevi_faq
    where estado <> 'archivada' and respuesta_md is not null
    order by tema, pregunta`;
  return {
    documentos: documentos
      .map((d) => ({ id: d.id, slug: d.slug, titulo: d.titulo, contenido: d.contenido, sinAprobar: d.estado !== "aprobada" }))
      .sort((a, b) => a.slug.localeCompare(b.slug)),
    faqs,
  };
}

/**
 * Guarda las ediciones ya aplicadas y revisadas: cada documento tocado suma una
 * versión nueva aprobada; cada pregunta frecuente tocada queda con la respuesta
 * nueva y aprobada; la pregunta frecuente nueva (si hay) entra aprobada.
 */
export async function guardarCambios(
  db: Db,
  usuarioId: string,
  pedido: string,
  aplicadas: EdicionAplicada[],
  nuevaFaq: NuevaFaq | null,
  base: BaseEditable,
) {
  const nota = `Actualizado desde el chat: ${pedido.slice(0, 200)}`;
  const vistos = new Set<string>();
  for (const a of aplicadas) {
    const clave = `${a.tipo}:${a.donde}`;
    if (vistos.has(clave)) continue; // contenidoNuevo ya tiene todas las ediciones de ese archivo
    vistos.add(clave);
    if (a.tipo === "documento") {
      const doc = base.documentos.find((d) => d.slug === a.donde)!;
      await db`
        insert into frevi_documento_versiones
          (organizacion_id, documento_id, numero, contenido_md, relevado_el, autor_id, estado, aprobado_por, aprobado_el, nota)
        values (
          frevi_org_actual(), ${doc.id},
          (select coalesce(max(numero), 0) + 1 from frevi_documento_versiones where documento_id = ${doc.id}),
          ${a.contenidoNuevo}, current_date, ${usuarioId}, 'aprobada', ${usuarioId}, now(), ${nota})`;
    } else {
      await db`
        update frevi_faq set respuesta_md = ${a.contenidoNuevo}, estado = 'aprobada',
          aprobado_por = ${usuarioId}, aprobado_el = now(), actualizado_el = now()
        where id = ${a.donde}`;
      await asegurarPruebaDeFicha(db, a.donde);
    }
  }
  if (nuevaFaq) {
    const [faq] = await db<{ id: string }[]>`
      insert into frevi_faq (organizacion_id, tema, pregunta, respuesta_md, fuente, estado, aprobado_por, aprobado_el)
      values (frevi_org_actual(), ${nuevaFaq.tema}, ${nuevaFaq.pregunta}, ${nuevaFaq.respuesta}, ${nota},
              'aprobada', ${usuarioId}, now())
      on conflict (organizacion_id, tema, pregunta) do update set
        respuesta_md = excluded.respuesta_md, fuente = excluded.fuente, estado = 'aprobada',
        aprobado_por = excluded.aprobado_por, aprobado_el = now(), actualizado_el = now()
      returning id`;
    await asegurarPruebaDeFicha(db, faq.id);
  }
}
