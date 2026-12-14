// Utilidades compartidas por los scripts de Frevi (fuera de Next.js).

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { exigirBaseLocal } from "../db/exigir-base-local";
import { leerDocumento, leerFaq, leerInstrucciones, leerPruebas } from "../lib/frevi/archivos";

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
 * Conexión directa a Postgres para scripts (DATABASE_URL, igual que el resto de SAE).
 * Como los demás scripts que escriben datos (db/exigir-base-local.ts), no corre
 * contra una base remota salvo que se pida con PERMITIR_BASE_REMOTA=1: así un
 * .env.local que apunta a producción no recibe una importación por error.
 */
export function conectar(nombreScript: string) {
  exigirBaseLocal(nombreScript);
  return postgres(process.env.DATABASE_URL!, { max: 1 });
}

/** Corre `fn` en una transacción con la organización cargada (la que lee frevi_org_actual()). */
export async function enOrganizacion<T>(sql: postgres.Sql, organizacionId: string, fn: (tx: postgres.TransactionSql) => Promise<T>) {
  return sql.begin(async (tx) => {
    // Como withUser(): se baja a sae_app para que RLS filtre por organización
    // (la conexión es superuser y, sin esto, leería las de todas).
    await tx`set local role sae_app`;
    await tx`select set_config('app.organizacion_id', ${organizacionId}, true)`;
    return fn(tx);
  }) as Promise<T>;
}
