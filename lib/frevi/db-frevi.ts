// Conexión a la base propia de Frevi (Supabase, FREVI_DATABASE_URL), separada
// de la de SAE (Neon). Ver db/frevi/001_frevi.sql.
//
// prepare: false porque el pooler de Supabase en modo transacción (puerto
// 6543, el recomendado para Vercel) no admite prepared statements.

import postgres from "postgres";
import type { Db } from "./repo";

let cliente: postgres.Sql | null = null;

function sqlFrevi(): postgres.Sql {
  if (!cliente) {
    const url = process.env.FREVI_DATABASE_URL;
    if (!url) throw new Error("Falta FREVI_DATABASE_URL (base de Frevi en Supabase).");
    cliente = postgres(url, { max: 5, idle_timeout: 20, connect_timeout: 10, prepare: false });
  }
  return cliente;
}

/**
 * Corre `fn` en una transacción de la base de Frevi con la organización fijada:
 * baja al rol frevi_app (sin BYPASSRLS) para que las políticas filtren por
 * app.organizacion_id. Los dos ajustes son LOCAL: se revierten al terminar.
 */
export function conOrganizacion<T>(organizacionId: string, fn: (db: Db) => Promise<T>): Promise<T> {
  return sqlFrevi().begin(async (tx) => {
    await tx`set local role frevi_app`;
    await tx`select set_config('app.organizacion_id', ${organizacionId}, true)`;
    return fn(tx);
  }) as Promise<T>;
}
