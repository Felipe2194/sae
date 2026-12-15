// Lo que queda de Frevi en Neon (061_frevi.sql y 062_frevi_a_supabase.sql):
// la sección y los roles, que solo da un administrador de SAE. El resto de
// Frevi vive en Supabase y se prueba en db/tests/frevi-base.test.ts.
//
// Requiere Postgres local con las migraciones aplicadas (ver
// rls-aislamiento.test.ts) y se ejecuta con: npm test

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { sql, withUser } from '@/lib/db';

type ConId = { id: string };

describe('Frevi: RLS', () => {
  const sufijo = randomUUID().slice(0, 8);

  let orgA: ConId;
  let orgB: ConId;
  let adminA: ConId;
  let miembroA: ConId;
  let miembroB: ConId;

  beforeAll(async () => {
    [orgA] = await sql<ConId[]>`
      insert into organizacion (nombre, slug) values (${'Frevi A ' + sufijo}, ${'frevi-a-' + sufijo}) returning id
    `;
    [orgB] = await sql<ConId[]>`
      insert into organizacion (nombre, slug) values (${'Frevi B ' + sufijo}, ${'frevi-b-' + sufijo}) returning id
    `;
    const usuario = async (org: ConId, apodo: string, rol: string) => {
      const [u] = await sql<ConId[]>`
        insert into usuario (organizacion_id, nombre, email, password_hash, rol, estado)
        values (${org.id}, ${apodo}, ${`frevi-${apodo}-${sufijo}@test.local`}, 'x', ${rol}::rol_usuario, 'activo')
        returning id
      `;
      return u;
    };
    adminA = await usuario(orgA, 'admin-a', 'administrador');
    miembroA = await usuario(orgA, 'miembro-a', 'miembro');
    miembroB = await usuario(orgB, 'miembro-b', 'miembro');

    await sql`
      insert into frevi_roles (organizacion_id, usuario_id, rol) values (${orgB.id}, ${miembroB.id}, 'probador')
    `;
  });

  afterAll(async () => {
    // frevi_roles cae en cascada al borrar la organización.
    await sql`delete from usuario where organizacion_id in (${orgA.id}, ${orgB.id})`;
    await sql`delete from organizacion where id in (${orgA.id}, ${orgB.id})`;
    await sql.end();
  });

  it('la sección arranca apagada en una organización nueva', async () => {
    const [org] = await sql<{ frevi_habilitado: boolean }[]>`
      select frevi_habilitado from organizacion where id = ${orgA.id}
    `;
    expect(org.frevi_habilitado).toBe(false);
  });

  it('cada organización ve solo sus roles', async () => {
    const roles = await withUser(miembroA.id, (tx) => tx`select usuario_id from frevi_roles`);
    expect(roles).toHaveLength(0);
  });

  it('las tablas que se mudaron a Supabase ya no están en Neon', async () => {
    const [f] = await sql<{ n: number }[]>`
      select count(*)::int as n from pg_tables
      where schemaname = 'public' and tablename like 'frevi\\_%' and tablename <> 'frevi_roles'
    `;
    expect(f.n).toBe(0);
  });

  it('frevi_org_actual() ignora app.organizacion_id cuando hay un usuario', async () => {
    const org = await withUser(miembroA.id, async (tx) => {
      await tx`select set_config('app.organizacion_id', ${orgB.id}, true)`;
      const [f] = await tx<{ org: string }[]>`select frevi_org_actual() as org`;
      return f.org;
    });
    expect(org).toBe(orgA.id);
  });

  it('un miembro no puede darse un rol de Frevi', async () => {
    await expect(
      withUser(miembroA.id, (tx) => tx`
        insert into frevi_roles (organizacion_id, usuario_id, rol) values (${orgA.id}, ${miembroA.id}, 'admin')
      `),
    ).rejects.toThrow();
  });

  it('un administrador da y quita roles en su organización', async () => {
    await withUser(adminA.id, (tx) => tx`
      insert into frevi_roles (organizacion_id, usuario_id, rol) values (${orgA.id}, ${miembroA.id}, 'probador')
    `);
    const roles = await withUser(miembroA.id, (tx) => tx<{ rol: string }[]>`
      select rol from frevi_roles where usuario_id = ${miembroA.id}
    `);
    expect(roles.map((r) => r.rol)).toEqual(['probador']);

    await withUser(adminA.id, (tx) => tx`delete from frevi_roles where usuario_id = ${miembroA.id}`);
    const despues = await sql`select 1 from frevi_roles where usuario_id = ${miembroA.id}`;
    expect(despues).toHaveLength(0);
  });
});
