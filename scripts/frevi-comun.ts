// Utilidades compartidas por los scripts de Frevi (fuera de Next.js).

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "dotenv";
import postgres from "postgres";
import { leerDocumento, leerFaq, leerInstrucciones, leerPruebas } from "../lib/frevi/archivos";

// FREVI_DATABASE_URL puede venir de .env.local, como en el resto de los scripts de SAE.
config({ path: ".env.local", quiet: true });

export function argumento(nombre: string): string | undefined {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
export const tieneOpcion = (nombre: string) => process.argv.includes(`--${nombre}`);

/** Lee la carpeta del asistente (la que tiene datos/, faq/, pruebas/ e instrucciones-frevi.md). */
export function leerCarpeta(carpeta: string) {
  const mds = (sub: string) =>
    readdirSync(join(carpeta, sub))
      .filter((f) => f.endsWith(".md") && f !== "LEEME.md")
      .sort();
  const documentos = mds("datos").map((f) => leerDocumento(f, readFileSync(join(carpeta, "datos", f), "utf8")));
  const faqs = mds("faq").flatMap((f) => leerFaq(readFileSync(join(carpeta, "faq", f), "utf8")));
  // En el repo asistente-utn las instrucciones están en docs/; en la entrega, en la raíz.
  const rutaInstrucciones = [join(carpeta, "docs", "instrucciones-frevi.md"), join(carpeta, "instrucciones-frevi.md")].find(existsSync);
  if (!rutaInstrucciones) throw new Error(`No encontré instrucciones-frevi.md en ${carpeta} ni en ${carpeta}/docs.`);
  const instrucciones = leerInstrucciones(readFileSync(rutaInstrucciones, "utf8"));
  const pruebas = leerPruebas(readFileSync(join(carpeta, "pruebas", "preguntas.md"), "utf8"));
  return { documentos, faqs, instrucciones, pruebas };
}

/**
 * Conexión a la base de Frevi (Supabase, FREVI_DATABASE_URL), la misma que usa
 * la app (lib/frevi/db-frevi.ts). Avisa a qué servidor se conecta, para que no
 * haya sorpresas si .env.local apunta a otra base.
 */
export function conectar(nombreScript: string) {
  const url = process.env.FREVI_DATABASE_URL;
  if (!url) {
    console.error(`${nombreScript}: falta FREVI_DATABASE_URL (la base de Frevi en Supabase).`);
    process.exit(1);
  }
  console.log(`${nombreScript}: base de Frevi en ${new URL(url).hostname}`);
  return postgres(url, { max: 1, prepare: false });
}

/**
 * Corre `fn` en una transacción con la organización cargada, igual que
 * conOrganizacion() en la app: baja a frevi_app (sin BYPASSRLS) para que las
 * políticas filtren por app.organizacion_id.
 */
export async function enOrganizacion<T>(sql: postgres.Sql, organizacionId: string, fn: (tx: postgres.TransactionSql) => Promise<T>) {
  return sql.begin(async (tx) => {
    await tx`set local role frevi_app`;
    await tx`select set_config('app.organizacion_id', ${organizacionId}, true)`;
    return fn(tx);
  }) as Promise<T>;
}
