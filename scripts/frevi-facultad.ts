// Alta de facultades y su perfil fijo en la base de Frevi (Supabase).
//
//   npx tsx scripts/frevi-facultad.ts ver --org <uuid>
//       Facultad de la organización y qué datos del perfil faltan o están sin confirmar.
//   npx tsx scripts/frevi-facultad.ts alta --codigo frc --nombre "Facultad Regional Córdoba" --siglas "UTN FRC" [--alias "Córdoba,FRC"]
//       Suma una facultad (la deja activa). No crea organizaciones.
//   npx tsx scripts/frevi-facultad.ts asignar --org <uuid> --codigo frc
//       Anota a qué facultad pertenece una organización de SAE. Si ya tenía
//       datos, se mueven con ella (la columna facultad se recalcula).
//   npx tsx scripts/frevi-facultad.ts perfil --codigo frc --archivo perfil.json
//       Carga los datos del perfil (secretarías, horarios, deportes...) que
//       reemplazan a los del archivo lib/frevi/facultades/<codigo>.ts.
//
// Corre como dueño de las tablas (FREVI_DATABASE_URL), no como frevi_app.

import { argumento, conectar } from "./frevi-comun";
import { readFileSync } from "node:fs";
import { perfilDe } from "../lib/frevi/facultades";
import { faltantesPerfil } from "../lib/frevi/perfil";
import { CODIGO_FACULTAD } from "../lib/frevi/facultad";

const TABLAS = [
  "frevi_documentos", "frevi_documento_versiones", "frevi_adjuntos", "frevi_faq",
  "frevi_instrucciones", "frevi_publicaciones", "frevi_publicacion_items",
  "frevi_conversaciones", "frevi_mensajes", "frevi_feedback", "frevi_pruebas",
  "frevi_corridas", "frevi_resultados", "frevi_bloqueos", "frevi_senales", "frevi_fuentes",
];

function requerido(nombre: string): string {
  const v = argumento(nombre);
  if (!v) {
    console.error(`Falta --${nombre}.`);
    process.exit(1);
  }
  return v;
}

async function main() {
  const accion = process.argv[2];
  const sql = conectar("frevi-facultad");
  try {
    if (accion === "ver") {
      const org = requerido("org");
      const [f] = await sql<{ codigo: string; nombre: string; siglas: string; datos: unknown }[]>`
        select f.codigo, f.nombre, f.siglas, p.datos
        from frevi_facultades f left join frevi_facultad_perfil p on p.facultad = f.codigo
        where f.codigo = frevi_facultad_de(${org})`;
      const { perfil, errores } = perfilDe(f, f.datos);
      console.log(`${f.nombre} (${f.codigo})`);
      for (const e of errores) console.log(`  dato inválido: ${e}`);
      const faltan = faltantesPerfil(perfil);
      console.log(faltan.length ? "Falta o sin confirmar:" : "Perfil completo.");
      for (const x of faltan) console.log(`  - ${x}`);
    } else if (accion === "alta") {
      const codigo = requerido("codigo");
      if (!CODIGO_FACULTAD.test(codigo)) throw new Error("Código inválido: minúsculas y números, 2 a 12 (ej. frc).");
      const alias = (argumento("alias") ?? "").split(",").map((a) => a.trim()).filter(Boolean);
      await sql`
        insert into frevi_facultades (codigo, nombre, siglas, alias)
        values (${codigo}, ${requerido("nombre")}, ${requerido("siglas")}, ${alias})
        on conflict (codigo) do update set nombre = excluded.nombre, siglas = excluded.siglas,
          alias = excluded.alias, activa = true`;
      await sql`insert into frevi_facultad_perfil (facultad) values (${codigo}) on conflict do nothing`;
      console.log(`Facultad ${codigo} lista. Falta su archivo lib/frevi/facultades/${codigo}.ts o cargar el perfil.`);
    } else if (accion === "asignar") {
      const org = requerido("org");
      const codigo = requerido("codigo");
      await sql.begin(async (tx) => {
        await tx`
          insert into frevi_organizaciones (organizacion_id, facultad) values (${org}, ${codigo})
          on conflict (organizacion_id) do update set facultad = excluded.facultad`;
        for (const t of TABLAS) {
          // El trigger recalcula la facultad desde la organización.
          await tx`update ${tx(t)} set facultad = facultad where organizacion_id = ${org}`;
        }
      });
      console.log(`Organización ${org} → ${codigo}.`);
    } else if (accion === "perfil") {
      const codigo = requerido("codigo");
      const datos = JSON.parse(readFileSync(requerido("archivo"), "utf8"));
      const [f] = await sql<{ codigo: string; nombre: string; siglas: string }[]>`
        select codigo, nombre, siglas from frevi_facultades where codigo = ${codigo}`;
      if (!f) throw new Error(`No existe la facultad ${codigo}.`);
      const { errores } = perfilDe(f, datos);
      if (errores.length) throw new Error(`El perfil tiene datos inválidos:\n  ${errores.join("\n  ")}`);
      await sql`
        insert into frevi_facultad_perfil (facultad, datos) values (${codigo}, ${sql.json(datos)})
        on conflict (facultad) do update set datos = excluded.datos, actualizado_el = now()`;
      console.log(`Perfil de ${codigo} guardado. Se ve en Frevi con la próxima publicación.`);
    } else {
      console.log("Acciones: ver, alta, asignar, perfil (ver el comentario del archivo).");
    }
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
