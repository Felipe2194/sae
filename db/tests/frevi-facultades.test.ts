// Varias facultades (db/frevi/007_frevi_facultades.sql): cada facultad ve lo
// suyo más lo APROBADO de rectorado que le aplica, y nunca lo de otra.
//
// Corre contra FREVI_DATABASE_URL (sin ella se saltea), como frevi-base.test.ts.
// Nunca apuntarla a la base de Supabase de producción: crea y borra filas.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { conOrganizacion } from '@/lib/frevi/db-frevi';
import { contenidoActual, perfilActual, textosActuales } from '@/lib/frevi/repo';
import { guardarFuentes, indiceFacultades, correrModulo } from '@/lib/frevi/fuentes/cargar';
import { moduloDigestoRectorado } from '@/lib/frevi/fuentes/resoluciones';

const url = process.env.FREVI_DATABASE_URL;

describe.skipIf(!url)('Frevi: varias facultades', () => {
  const orgA = randomUUID(); // sin anotar: queda en la FRVM
  const orgB = randomUUID(); // otra facultad
  const cod = 't' + randomUUID().replace(/-/g, '').slice(0, 8).replace(/^[0-9]/, 'x');
  let duenio: postgres.Sql;

  const doc = (
    org: string,
    slug: string,
    emisor: 'facultad' | 'rectorado',
    alcance: string[],
    estadoVersion: 'aprobada' | 'propuesta' = 'aprobada',
  ) =>
    conOrganizacion(org, async (db) => {
      const [d] = await db<{ id: string }[]>`
        insert into frevi_documentos (organizacion_id, slug, titulo, tema, estado, emisor, alcance)
        values (frevi_org_actual(), ${slug}, ${slug}, 'x', 'revisado', ${emisor}, ${alcance})
        returning id`;
      await db`
        insert into frevi_documento_versiones (organizacion_id, documento_id, numero, contenido_md, estado)
        values (frevi_org_actual(), ${d.id}, 1, ${'Texto ' + slug}, ${estadoVersion})`;
    });

  beforeAll(async () => {
    duenio = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await duenio`
      insert into frevi_facultades (codigo, nombre, siglas, alias)
      values (${cod}, 'Facultad Regional de Prueba', ${'UTN ' + cod.toUpperCase()}, ${['Regional de Prueba']})`;
    await duenio`insert into frevi_organizaciones (organizacion_id, facultad) values (${orgB}, ${cod})`;
    await duenio`insert into frevi_facultad_perfil (facultad) values (${cod})`;
    for (const org of [orgA, orgB]) {
      await conOrganizacion(org, (db) => db`
        insert into frevi_instrucciones (organizacion_id, version, contenido, estado)
        values (frevi_org_actual(), 1, 'Instrucciones', 'aprobada')`);
    }
    await doc(orgA, 'rect-todas', 'rectorado', []);
    await doc(orgA, 'rect-solo-frvm', 'rectorado', ['frvm']);
    await doc(orgA, 'rect-solo-b', 'rectorado', [cod]);
    await doc(orgA, 'rect-borrador', 'rectorado', [], 'propuesta');
    await doc(orgA, 'propio-frvm', 'facultad', []);
    await doc(orgB, 'propio-b', 'facultad', []);
    await conOrganizacion(orgA, (db) => db`
      insert into frevi_faq (organizacion_id, tema, pregunta, respuesta_md, estado, emisor, alcance)
      values (frevi_org_actual(), 'calendario', 'Cuándo empieza 2027', 'En marzo', 'aprobada', 'rectorado', '{}'),
             (frevi_org_actual(), 'becas', 'Becas FRVM', 'En la SAE', 'aprobada', 'facultad', '{}')`);
  });

  afterAll(async () => {
    for (const t of ['frevi_documentos', 'frevi_faq', 'frevi_instrucciones', 'frevi_fuentes']) {
      await duenio`delete from ${duenio(t)} where organizacion_id in (${orgA}, ${orgB})`;
    }
    await duenio`delete from frevi_organizaciones where organizacion_id = ${orgB}`;
    await duenio`delete from frevi_facultad_perfil where facultad = ${cod}`;
    await duenio`delete from frevi_facultades where codigo = ${cod}`;
    await duenio.end();
  });

  it('la columna facultad la fija la organización, no quien inserta', async () => {
    const [f] = await conOrganizacion(orgB, (db) => db<{ facultad: string }[]>`
      insert into frevi_faq (organizacion_id, tema, pregunta, estado, facultad)
      values (frevi_org_actual(), 'x', 'Intento', 'borrador', 'frvm')
      returning facultad`);
    expect(f.facultad).toBe(cod);
    const [a] = await duenio<{ facultad: string }[]>`
      select facultad from frevi_documentos where organizacion_id = ${orgA} and slug = 'propio-frvm'`;
    expect(a.facultad).toBe('frvm');
  });

  it('el alcance solo nombra facultades que existen, y solo en lo de rectorado', async () => {
    await expect(conOrganizacion(orgA, (db) => db`
      insert into frevi_faq (organizacion_id, tema, pregunta, emisor, alcance)
      values (frevi_org_actual(), 'x', 'Mal', 'rectorado', '{noexiste}')`)).rejects.toThrow();
    await expect(conOrganizacion(orgA, (db) => db`
      insert into frevi_faq (organizacion_id, tema, pregunta, emisor, alcance)
      values (frevi_org_actual(), 'x', 'Mal 2', 'facultad', '{frvm}')`)).rejects.toThrow();
  });

  it('la otra facultad recibe solo lo aprobado de rectorado que le aplica', async () => {
    const docs = await conOrganizacion(orgB, (db) => db<{ slug: string }[]>`
      select slug from frevi_compartido_documentos() order by slug`);
    expect(docs.map((d) => d.slug)).toEqual(['rect-solo-b', 'rect-todas']);
    const faqs = await conOrganizacion(orgB, (db) => db<{ pregunta: string }[]>`
      select pregunta from frevi_compartido_faq()`);
    expect(faqs.map((f) => f.pregunta)).toEqual(['Cuándo empieza 2027']);
  });

  it('el RLS de cada tabla no cambia: la otra facultad no puede leer ni editar lo ajeno', async () => {
    const vistos = await conOrganizacion(orgB, (db) => db<{ slug: string }[]>`
      select slug from frevi_documentos where organizacion_id = ${orgA}`);
    expect(vistos).toHaveLength(0);
    const editados = await conOrganizacion(orgB, (db) => db`
      update frevi_documentos set titulo = 'pisado' where organizacion_id = ${orgA} returning id`);
    expect(editados).toHaveLength(0);
  });

  it('sin organización fijada, lo compartido no devuelve nada', async () => {
    const filas = await duenio.begin(async (tx) => {
      await tx`set local role frevi_app`;
      return tx`select * from frevi_compartido_documentos()`;
    });
    expect(filas).toHaveLength(0);
  });

  it('la base de cada facultad: propio + rectorado que aplica, con su perfil', async () => {
    const b = await conOrganizacion(orgB, (db) => contenidoActual(db, true));
    expect(b!.baseMd).toContain(`<perfil_facultad codigo="${cod}">`);
    expect(b!.baseMd).toContain('propio-b.md');
    expect(b!.baseMd).toContain('rect-todas.md');
    expect(b!.baseMd).toContain('rect-solo-b.md');
    expect(b!.baseMd).not.toContain('propio-frvm.md');
    expect(b!.baseMd).not.toContain('rect-solo-frvm.md');
    expect(b!.baseMd).not.toContain('rect-borrador.md');
    expect(b!.baseMd).not.toContain('Becas FRVM');

    const a = await conOrganizacion(orgA, (db) => contenidoActual(db, true));
    expect(a!.baseMd).toContain('<perfil_facultad codigo="frvm">');
    expect(a!.baseMd).toContain('rect-solo-frvm.md');
    expect(a!.baseMd).not.toContain('propio-b.md');
  });

  it('cada facultad ve y edita solo su perfil', async () => {
    await conOrganizacion(orgB, (db) => db`
      update frevi_facultad_perfil set datos = ${db.json({ direccion: 'Calle 1' })} where facultad = ${cod}`);
    const { perfil } = await conOrganizacion(orgB, (db) => perfilActual(db));
    expect(perfil.direccion).toBe('Calle 1');
    expect((await conOrganizacion(orgB, (db) => textosActuales(db))).siglas).toBe('UTN ' + cod.toUpperCase());
    const ajeno = await conOrganizacion(orgB, (db) => db`select facultad from frevi_facultad_perfil where facultad = 'frvm'`);
    expect(ajeno).toHaveLength(0);
    const pisado = await conOrganizacion(orgB, (db) => db`
      update frevi_facultad_perfil set datos = '{}' where facultad = 'frvm' returning facultad`);
    expect(pisado).toHaveLength(0);
  });

  it('el módulo de rectorado deja borradores etiquetados y no repite', async () => {
    const lector = {
      async listarDesde() {
        return [
          { numero: 'Res. 900/2026', titulo: 'Para la Regional de Prueba', fecha: '2026-12-10', texto: 'Solo Regional de Prueba.' },
          { numero: 'Res. 901/2026', titulo: 'Calendario', fecha: '2026-12-11', texto: 'Para todas.' },
          { numero: 'Res. 902/2026', titulo: 'Sin texto', fecha: '2026-12-12' },
        ];
      },
    };
    const r1 = await conOrganizacion(orgA, async (db) =>
      correrModulo(db, moduloDigestoRectorado(lector, await indiceFacultades(db))));
    expect(r1).toEqual({ nuevas: 3, repetidas: 0, borradores: ['rect-res-900-2026', 'rect-res-901-2026'] });
    const r2 = await conOrganizacion(orgA, async (db) =>
      guardarFuentes(db, await moduloDigestoRectorado(lector, await indiceFacultades(db)).traerNuevas!(null)));
    expect(r2.repetidas).toBe(3);

    const [d] = await duenio<{ emisor: string; alcance: string[]; estado: string }[]>`
      select d.emisor, d.alcance, d.estado from frevi_documentos d
      where d.organizacion_id = ${orgA} and d.slug = 'rect-res-900-2026'`;
    expect(d).toEqual({ emisor: 'rectorado', alcance: [cod], estado: 'borrador' });
    // En borrador: la otra facultad todavía no lo recibe.
    const compartidos = await conOrganizacion(orgB, (db) => db<{ slug: string }[]>`
      select slug from frevi_compartido_documentos() where slug like 'rect-res-%'`);
    expect(compartidos).toHaveLength(0);
  });
});
