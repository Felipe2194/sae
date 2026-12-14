// Base propia de Frevi (Supabase, db/frevi/001_frevi.sql): las políticas
// filtran por organización aunque la conexión sea del dueño de las tablas,
// porque conOrganizacion() baja a frevi_app (sin BYPASSRLS).
//
// Corre contra FREVI_DATABASE_URL. Sin esa variable se saltea. En local:
//   docker exec sae-db-1 psql -U postgres -c "create database frevi_local"
//   FREVI_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/frevi_local npx tsx db/frevi/migrar.ts
//   FREVI_DATABASE_URL=... npm test
// Nunca apuntarla a la base de Supabase de producción: crea y borra filas.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { conOrganizacion } from '@/lib/frevi/db-frevi';

const url = process.env.FREVI_DATABASE_URL;

describe.skipIf(!url)('Frevi: base propia (Supabase)', () => {
  const orgA = randomUUID();
  const orgB = randomUUID();
  let duenio: postgres.Sql;

  beforeAll(async () => {
    duenio = postgres(url!, { max: 1, prepare: false });
    await conOrganizacion(orgA, (db) => db`
      insert into frevi_documentos (organizacion_id, slug, titulo, tema)
      values (frevi_org_actual(), 'becas', 'Becas A', 'becas')
    `);
    await conOrganizacion(orgB, (db) => db`
      insert into frevi_documentos (organizacion_id, slug, titulo, tema)
      values (frevi_org_actual(), 'becas', 'Becas B', 'becas')
    `);
  });

  afterAll(async () => {
    await duenio`delete from frevi_documentos where organizacion_id in (${orgA}, ${orgB})`;
    await duenio.end();
  });

  it('cada organización ve solo sus documentos', async () => {
    const titulos = await conOrganizacion(orgA, (db) => db<{ titulo: string }[]>`
      select titulo from frevi_documentos where organizacion_id in (${orgA}, ${orgB})
    `);
    expect(titulos.map((t) => t.titulo)).toEqual(['Becas A']);
  });

  it('no deja insertar en otra organización', async () => {
    await expect(
      conOrganizacion(orgA, (db) => db`
        insert into frevi_documentos (organizacion_id, slug, titulo, tema)
        values (${orgB}, 'intruso', 'Intruso', 'x')
      `),
    ).rejects.toThrow();
  });

  it('frevi_app sin organización no ve nada', async () => {
    const filas = await duenio.begin(async (tx) => {
      await tx`set local role frevi_app`;
      return tx`select 1 from frevi_documentos where organizacion_id in (${orgA}, ${orgB})`;
    });
    expect(filas).toHaveLength(0);
  });
});
