// Aprobación inicial de Frevi: deja aprobado lo que hoy está cargado y publica
// la primera versión, para arrancar a usarlo y corregir sobre la marcha (desde
// el chat: "Mal" → corregir y publicar, o "Actualizar un dato").
//
//   npx tsx scripts/frevi-aprobar-inicial.ts [--org <uuid>] [--usuario <uuid>] [--incluir-con-pendiente] [--aplicar]
//
// Sin --aplicar solo muestra qué haría (no escribe nada). Con --aplicar, todo en
// una transacción:
// - instrucciones: la última versión queda aprobada
// - documentos: la última versión de cada uno queda aprobada
// - preguntas frecuentes en borrador CON respuesta quedan aprobadas. Las que
//   tienen una nota "PENDIENTE" (falta confirmar algo con la SAE) quedan en
//   borrador salvo con --incluir-con-pendiente; las que no tienen respuesta
//   (estado pendiente) no se tocan: no hay nada que aprobar.
// - publica una versión nueva con todo lo aprobado.
//
// Ojo: una pregunta frecuente aprobada tiene prioridad sobre los documentos y
// el importador (frevi-importar.ts) ya no la pisa: desde acá se corrige en la
// sección, no en los archivos del repo.

import { argumento, conectar, enOrganizacion, tieneOpcion } from "./frevi-comun";
import { publicar } from "../lib/frevi/repo";

async function main() {
  const aplicar = tieneOpcion("aplicar");
  const conPendiente = tieneOpcion("incluir-con-pendiente");
  const usuario = argumento("usuario") ?? null;
  const sql = conectar("frevi-aprobar-inicial");

  try {
    // Sin --org: si en la base de Frevi hay una sola organización, es esa.
    let org = argumento("org");
    if (!org) {
      const orgs = await sql<{ organizacion_id: string }[]>`select distinct organizacion_id from frevi_instrucciones`;
      if (orgs.length !== 1) {
        console.error(`Hay ${orgs.length} organizaciones: indicá cuál con --org <uuid>.`);
        process.exit(1);
      }
      org = orgs[0].organizacion_id;
    }
    console.log(`Organización ${org}${aplicar ? "" : " · SIMULACIÓN: no se escribe nada (agregá --aplicar)"}`);

    await enOrganizacion(sql, org, async (tx) => {
      const [instr] = await tx<{ id: string; version: number; estado: string }[]>`
        select id, version, estado from frevi_instrucciones where estado <> 'rechazada' order by version desc limit 1`;
      if (!instr) throw new Error("No hay instrucciones cargadas: corré antes scripts/frevi-importar.ts.");

      const docs = await tx<{ id: string; slug: string; numero: number; estado: string }[]>`
        select distinct on (v.documento_id) v.id, d.slug, v.numero, v.estado
        from frevi_documento_versiones v join frevi_documentos d on d.id = v.documento_id
        where v.estado <> 'rechazada'
        order by v.documento_id, v.numero desc`;

      const faqs = await tx<{ id: string; tema: string; pregunta: string; con_pendiente: boolean }[]>`
        select id, tema, pregunta, pendiente is not null as con_pendiente
        from frevi_faq
        where estado = 'borrador' and respuesta_md is not null
          and (${conPendiente} or pendiente is null)
        order by tema, pregunta`;
      const [quedan] = await tx<{ borrador: number; pendiente: number }[]>`
        select count(*) filter (where estado = 'borrador')::int as borrador,
               count(*) filter (where estado = 'pendiente')::int as pendiente
        from frevi_faq`;

      console.log(`\nInstrucciones: versión ${instr.version} (${instr.estado}) → aprobada`);
      console.log(`Documentos (${docs.length}):`);
      for (const d of docs) console.log(`  ${d.slug} v${d.numero} (${d.estado}) → aprobada`);
      console.log(`Preguntas frecuentes a aprobar (${faqs.length}):`);
      for (const f of faqs) console.log(`  [${f.tema}] ${f.pregunta}${f.con_pendiente ? "  (tiene nota PENDIENTE)" : ""}`);
      console.log(
        `Quedan sin aprobar: ${quedan.borrador - faqs.length} en borrador (con nota PENDIENTE) y ${quedan.pendiente} sin respuesta.`,
      );

      if (!aplicar) return;

      await tx`
        update frevi_instrucciones set estado = 'aprobada', aprobado_por = ${usuario}, aprobado_el = now()
        where id = ${instr.id} and estado = 'propuesta'`;
      if (docs.length) {
        await tx`
          update frevi_documento_versiones set estado = 'aprobada', aprobado_por = ${usuario}, aprobado_el = now()
          where id in ${tx(docs.map((d) => d.id))} and estado = 'propuesta'`;
      }
      if (faqs.length) {
        await tx`
          update frevi_faq set estado = 'aprobada', aprobado_por = ${usuario}, aprobado_el = now(), actualizado_el = now()
          where id in ${tx(faqs.map((f) => f.id))}`;
      }
      const numero = await publicar(tx, usuario as string, "Aprobación inicial: se arranca con lo cargado y se corrige sobre la marcha");
      console.log(`\nListo: publicada la versión ${numero}.`);
    });
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
