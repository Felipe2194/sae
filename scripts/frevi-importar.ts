// Carga en la base los textos de la carpeta del asistente. Se puede correr las veces
// que haga falta: no duplica nada.
//
//   npx tsx scripts/frevi-importar.ts --org <uuid de la organización> --carpeta <ruta> [--usuario <uuid>]
//
// - datos/*.md      → frevi_documentos + una versión nueva (estado "propuesta") solo si el texto cambió
// - faq/*.md        → frevi_faq (no pisa las que ya están aprobadas)
// - instrucciones   → frevi_instrucciones, versión nueva (estado "propuesta") solo si cambió
// - pruebas         → frevi_pruebas
// No carga nada aprobado: aprobar es tarea de la SAE desde la sección.

import { argumento, conectar, enOrganizacion, leerCarpeta } from "./frevi-comun";

async function main() {
  const org = argumento("org");
  const carpeta = argumento("carpeta");
  const usuario = argumento("usuario") ?? null;
  if (!org || !carpeta) {
    console.error("Uso: --org <uuid> --carpeta <ruta> [--usuario <uuid>]");
    process.exit(1);
  }
  const { documentos, faqs, instrucciones, pruebas } = leerCarpeta(carpeta);
  const sql = conectar("frevi-importar");
  const cuenta = { documentosNuevos: 0, versionesNuevas: 0, faqs: 0, faqsAprobadasSinTocar: 0, instrucciones: 0, pruebas: 0 };

  try {
    await enOrganizacion(sql, org, async (tx) => {
      for (const d of documentos) {
        const [doc] = await tx<{ id: string; nuevo: boolean }[]>`
          insert into frevi_documentos (organizacion_id, slug, titulo, tema)
          values (frevi_org_actual(), ${d.slug}, ${d.titulo}, ${d.tema})
          on conflict (organizacion_id, slug) do update
            set titulo = excluded.titulo, tema = excluded.tema, actualizado_el = now()
          returning id, (xmax = 0) as nuevo`;
        if (doc.nuevo) cuenta.documentosNuevos++;
        const [ultima] = await tx<{ numero: number; contenido_md: string }[]>`
          select numero, contenido_md from frevi_documento_versiones
          where documento_id = ${doc.id} order by numero desc limit 1`;
        if (!ultima || ultima.contenido_md !== d.contenido_md) {
          await tx`
            insert into frevi_documento_versiones (organizacion_id, documento_id, numero, contenido_md, relevado_el, autor_id, nota)
            values (frevi_org_actual(), ${doc.id}, ${(ultima?.numero ?? 0) + 1}, ${d.contenido_md},
                    current_date, ${usuario}, 'Importado desde datos/')`;
          cuenta.versionesNuevas++;
        }
      }

      for (const f of faqs) {
        const r = await tx`
          insert into frevi_faq (organizacion_id, tema, pregunta, variantes, respuesta_md, fuente, pendiente, estado)
          values (frevi_org_actual(), ${f.tema}, ${f.pregunta}, ${f.variantes}, ${f.respuesta_md}, ${f.fuente}, ${f.pendiente},
                  ${f.estado === "aprobada" ? "borrador" : f.estado})
          on conflict (organizacion_id, tema, pregunta) do update
            set variantes = excluded.variantes, respuesta_md = excluded.respuesta_md, fuente = excluded.fuente,
                pendiente = excluded.pendiente, estado = excluded.estado, actualizado_el = now()
            where frevi_faq.estado <> 'aprobada'`;
        if (r.count === 0) cuenta.faqsAprobadasSinTocar++;
        else cuenta.faqs++;
      }

      const [ultimaInstr] = await tx<{ version: number; contenido: string }[]>`
        select version, contenido from frevi_instrucciones order by version desc limit 1`;
      if (!ultimaInstr || ultimaInstr.contenido !== instrucciones) {
        await tx`
          insert into frevi_instrucciones (organizacion_id, version, contenido, autor_id)
          values (frevi_org_actual(), ${(ultimaInstr?.version ?? 0) + 1}, ${instrucciones}, ${usuario})`;
        cuenta.instrucciones++;
      }

      for (const p of pruebas) {
        await tx`
          insert into frevi_pruebas (organizacion_id, codigo, tema, pregunta, debe_decir, no_debe)
          values (frevi_org_actual(), ${p.codigo}, ${`${p.tema} · ${p.subtema}`}, ${p.pregunta}, ${p.debe_decir}, ${p.no_debe})
          on conflict (organizacion_id, codigo) do update
            set tema = excluded.tema, pregunta = excluded.pregunta, debe_decir = excluded.debe_decir, no_debe = excluded.no_debe`;
        cuenta.pruebas++;
      }
    });
    console.log("Importación lista:", cuenta);
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
