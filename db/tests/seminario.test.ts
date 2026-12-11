// Módulo Seminario (063_seminario.sql): quién ve y quién carga qué.
// Requiere Postgres local con las migraciones aplicadas. npm test

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { sql, withUser } from '@/lib/db';
import { cargarEdicion, contextosDe } from '@/lib/seminario/cargar';

type ConId = { id: string };

describe('Seminario', () => {
  const sufijo = randomUUID().slice(0, 8);
  let org: ConId;
  let otraOrg: ConId;
  let editor: ConId;
  let lector: ConId;
  let profeMate: ConId; // Matemática en la comisión A
  let profeFisica: ConId; // Física en la comisión A
  let otro: ConId; // de la otra organización
  let edicion: ConId;
  let comA: ConId;
  let comB: ConId;
  let mate: ConId;
  let fisica: ConId;
  let mateP1: ConId;
  let fisicaP1: ConId;
  let inscA: ConId; // alumno en la comisión A
  let inscB: ConId; // alumno en la comisión B
  let alumnoB: ConId;

  beforeAll(async () => {
    [org] = await sql<ConId[]>`
      insert into organizacion (nombre, slug, seminario_habilitado) values (${'Sem ' + sufijo}, ${'sem-' + sufijo}, true) returning id
    `;
    [otraOrg] = await sql<ConId[]>`
      insert into organizacion (nombre, slug) values (${'Sem otra ' + sufijo}, ${'sem-otra-' + sufijo}) returning id
    `;
    const usuario = async (o: ConId, apodo: string) => {
      const [u] = await sql<ConId[]>`
        insert into usuario (organizacion_id, nombre, email, password_hash, rol, estado)
        values (${o.id}, ${apodo}, ${`sem-${apodo}-${sufijo}@test.local`}, 'x', 'miembro', 'activo')
        returning id
      `;
      return u;
    };
    editor = await usuario(org, 'editor');
    lector = await usuario(org, 'lector');
    profeMate = await usuario(org, 'mate');
    profeFisica = await usuario(org, 'fisica');
    otro = await usuario(otraOrg, 'otro');
    await sql`
      insert into usuario_permiso (usuario_id, organizacion_id, modulo, nivel) values
        (${editor.id}, ${org.id}, 'seminario', 'editor'),
        (${lector.id}, ${org.id}, 'seminario', 'lector'),
        (${otro.id}, ${otraOrg.id}, 'seminario', 'editor')
    `;

    // La configuración la arma el editor, como en la app.
    await withUser(editor.id, async (tx) => {
      [edicion] = await tx<ConId[]>`
        insert into seminario_edicion (organizacion_id, nombre, anio) values (mi_organizacion_id(), 'Seminario 2027', 2027) returning id
      `;
      [mate] = await tx<ConId[]>`insert into seminario_materia (organizacion_id, nombre) values (mi_organizacion_id(), 'Matemática') returning id`;
      [fisica] = await tx<ConId[]>`insert into seminario_materia (organizacion_id, nombre) values (mi_organizacion_id(), 'Física') returning id`;
      [comA] = await tx<ConId[]>`insert into seminario_comision (organizacion_id, edicion_id, nombre) values (mi_organizacion_id(), ${edicion.id}, 'A') returning id`;
      [comB] = await tx<ConId[]>`insert into seminario_comision (organizacion_id, edicion_id, nombre) values (mi_organizacion_id(), ${edicion.id}, 'B') returning id`;
      [mateP1] = await tx<ConId[]>`
        insert into seminario_evaluacion (organizacion_id, edicion_id, materia_id, nombre) values (mi_organizacion_id(), ${edicion.id}, ${mate.id}, 'Parcial 1') returning id
      `;
      [fisicaP1] = await tx<ConId[]>`
        insert into seminario_evaluacion (organizacion_id, edicion_id, materia_id, nombre) values (mi_organizacion_id(), ${edicion.id}, ${fisica.id}, 'Parcial 1') returning id
      `;
      await tx`
        insert into seminario_docente (comision_id, materia_id, usuario_id) values
          (${comA.id}, ${mate.id}, ${profeMate.id}), (${comA.id}, ${fisica.id}, ${profeFisica.id})
      `;
      const [a] = await tx<ConId[]>`
        insert into estudiante (organizacion_id, dni, apellido, nombre, email) values (mi_organizacion_id(), '42000001', 'Alumno', 'A', 'a@ejemplo.com') returning id
      `;
      [alumnoB] = await tx<ConId[]>`
        insert into estudiante (organizacion_id, dni, apellido, nombre) values (mi_organizacion_id(), '42000002', 'Alumno', 'B') returning id
      `;
      [inscA] = await tx<ConId[]>`
        insert into seminario_inscripcion (organizacion_id, edicion_id, estudiante_id, comision_id) values (mi_organizacion_id(), ${edicion.id}, ${a.id}, ${comA.id}) returning id
      `;
      [inscB] = await tx<ConId[]>`
        insert into seminario_inscripcion (organizacion_id, edicion_id, estudiante_id, comision_id) values (mi_organizacion_id(), ${edicion.id}, ${alumnoB.id}, ${comB.id}) returning id
      `;
    });
  });

  afterAll(async () => {
    const orgs = [org.id, otraOrg.id];
    await sql`delete from seminario_nota_historial where inscripcion_id in (select id from seminario_inscripcion where organizacion_id in ${sql(orgs)})`;
    await sql`delete from seminario_nota where inscripcion_id in (select id from seminario_inscripcion where organizacion_id in ${sql(orgs)})`;
    await sql`delete from seminario_inscripcion where organizacion_id in ${sql(orgs)}`;
    await sql`delete from seminario_docente where comision_id in (select id from seminario_comision where organizacion_id in ${sql(orgs)})`;
    await sql`delete from seminario_evaluacion where organizacion_id in ${sql(orgs)}`;
    await sql`delete from seminario_comision where organizacion_id in ${sql(orgs)}`;
    await sql`delete from seminario_edicion where organizacion_id in ${sql(orgs)}`;
    await sql`delete from seminario_materia where organizacion_id in ${sql(orgs)}`;
    await sql`delete from seminario_tipo where organizacion_id in ${sql(orgs)}`;
    await sql`delete from estudiante where organizacion_id in ${sql(orgs)}`;
    await sql`delete from usuario where organizacion_id in ${sql(orgs)}`;
    await sql`delete from organizacion where id in ${sql(orgs)}`;
    await sql.end();
  });

  const nota = (usuario: ConId, insc: ConId, ev: ConId, valor: number) =>
    withUser(usuario.id, (tx) => tx`
      insert into seminario_nota (inscripcion_id, evaluacion_id, valor) values (${insc.id}, ${ev.id}, ${valor})
      on conflict (inscripcion_id, evaluacion_id) do update set valor = excluded.valor
    `);

  it('el profe solo ve a los alumnos de sus comisiones', async () => {
    const vistas = await withUser(profeMate.id, (tx) => tx<ConId[]>`select id from seminario_inscripcion`);
    expect(vistas.map((i) => i.id)).toEqual([inscA.id]);
    const estudiantes = await withUser(profeMate.id, (tx) => tx<ConId[]>`select id from estudiante`);
    expect(estudiantes).toHaveLength(1);
    const [{ veo }] = await withUser(profeMate.id, (tx) => tx<[{ veo: boolean }]>`select veo_seminario() as veo`);
    expect(veo).toBe(true);
  });

  it('el profe carga notas de su materia y comisión, y nada más', async () => {
    await nota(profeMate, inscA, mateP1, 7);
    // Otra materia en su comisión.
    await expect(nota(profeMate, inscA, fisicaP1, 7)).rejects.toThrow();
    // Su materia en otra comisión.
    await expect(nota(profeMate, inscB, mateP1, 7)).rejects.toThrow();
    // El de Física no puede pisar la de Matemática.
    await expect(
      withUser(profeFisica.id, (tx) => tx`update seminario_nota set valor = 2 where evaluacion_id = ${mateP1.id}`),
    ).resolves.toHaveProperty('count', 0);
  });

  it('cada cambio de nota queda en el historial con quién lo hizo', async () => {
    await nota(profeMate, inscA, mateP1, 8);
    await nota(profeMate, inscA, mateP1, 8); // sin cambio: no suma
    const h = await sql<{ valor_anterior: string | null; valor_nuevo: string; usuario_id: string }[]>`
      select valor_anterior, valor_nuevo, usuario_id from seminario_nota_historial
      where inscripcion_id = ${inscA.id} order by id
    `;
    expect(h.map((x) => [x.valor_anterior && Number(x.valor_anterior), Number(x.valor_nuevo)])).toEqual([
      [null, 7],
      [7, 8],
    ]);
    expect(h.every((x) => x.usuario_id === profeMate.id)).toBe(true);
  });

  it('nadie borra notas, inscripciones ni historial desde la app', async () => {
    await expect(withUser(editor.id, (tx) => tx`delete from seminario_nota`)).rejects.toThrow();
    await expect(withUser(editor.id, (tx) => tx`delete from seminario_inscripcion`)).rejects.toThrow();
    await expect(withUser(editor.id, (tx) => tx`delete from seminario_nota_historial`)).rejects.toThrow();
    await expect(
      withUser(editor.id, (tx) => tx`
        insert into seminario_nota_historial (inscripcion_id, evaluacion_id, valor_nuevo, ausente_nuevo)
        values (${inscA.id}, ${mateP1.id}, 10, false)
      `),
    ).rejects.toThrow();
  });

  it('el lector ve todo pero no escribe; el profe no inscribe', async () => {
    const vistas = await withUser(lector.id, (tx) => tx<ConId[]>`select id from seminario_inscripcion`);
    expect(vistas).toHaveLength(2);
    await expect(nota(lector, inscA, mateP1, 1)).rejects.toThrow();
    await expect(
      withUser(profeMate.id, (tx) => tx`
        insert into seminario_inscripcion (organizacion_id, edicion_id, estudiante_id)
        values (mi_organizacion_id(), ${edicion.id}, ${alumnoB.id})
      `),
    ).rejects.toThrow();
  });

  it('otra organización no ve nada', async () => {
    const vistas = await withUser(otro.id, (tx) => tx<ConId[]>`select id from seminario_inscripcion`);
    expect(vistas).toHaveLength(0);
    await expect(nota(otro, inscA, mateP1, 1)).rejects.toThrow();
  });

  it('una inscripción anulada no admite notas nuevas del profe', async () => {
    await withUser(editor.id, (tx) => tx`update seminario_inscripcion set anulada_en = now() where id = ${inscA.id}`);
    await expect(nota(profeMate, inscA, mateP1, 9)).rejects.toThrow();
    await withUser(editor.id, (tx) => tx`update seminario_inscripcion set anulada_en = null where id = ${inscA.id}`);
  });

  it('las variables del mail salen de las notas y la regla', async () => {
    const ctx = await withUser(editor.id, async (tx) => {
      const datos = await cargarEdicion(tx, edicion.id);
      return contextosDe(datos!).get(inscA.id)!;
    });
    expect(ctx.comision).toBe('A');
    expect(ctx.materias).toEqual([
      { materia: 'Física', condicion: 'En curso', nota: '' },
      { materia: 'Matemática', condicion: 'Aprobado', nota: '8' },
    ]);
    expect(ctx.todas_aprobadas).toBe(false);
  });
});
