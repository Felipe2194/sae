// Aplica las migraciones de Frevi (db/frevi/*.sql) en su base propia
// (Supabase), la de FREVI_DATABASE_URL. Las de SAE (db/migrations) siguen
// yendo a Neon con db/migrate.ts.
// Uso: npx tsx db/frevi/migrar.ts

import { config } from "dotenv";
config({ path: ".env.local" });

import postgres from "postgres";
import fs from "node:fs";
import path from "node:path";

async function migrar() {
  const url = process.env.FREVI_DATABASE_URL;
  if (!url) {
    console.error("Falta FREVI_DATABASE_URL (la cadena de conexión de Supabase).");
    process.exit(1);
  }
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await sql`
      create table if not exists _frevi_migraciones (
        id serial primary key,
        nombre text unique not null,
        aplicada_en timestamptz not null default now()
      )`;
    // Tabla de control: tampoco la tiene que ver la API de Supabase.
    await sql`alter table _frevi_migraciones enable row level security`;

    const dir = path.join(process.cwd(), "db/frevi");
    const archivos = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    for (const archivo of archivos) {
      const [ya] = await sql`select 1 from _frevi_migraciones where nombre = ${archivo}`;
      if (ya) {
        console.log(`  skip  ${archivo}`);
        continue;
      }
      console.log(`  run   ${archivo}`);
      await sql.unsafe(fs.readFileSync(path.join(dir, archivo), "utf-8"));
      await sql`insert into _frevi_migraciones (nombre) values (${archivo})`;
      console.log(`  ✓     ${archivo}`);
    }
    console.log("\nMigraciones de Frevi aplicadas.");
  } finally {
    await sql.end();
  }
}

migrar().catch((e) => {
  console.error(e);
  process.exit(1);
});
