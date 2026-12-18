// Pruebas antes de publicar (etapa 3). Corre contra FREVI_DATABASE_URL; sin esa variable se saltea.
// El modelo y el juez se reemplazan por un probador falso: no se llama a la API.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { conOrganizacion } from '@/lib/frevi/db-frevi';
import { publicar } from '@/lib/frevi/repo';
import { aprobarFaq, faqBorrador } from '@/lib/frevi/revision';
import {
  cambiarPrueba,
  correrPruebas,
  datosParaPublicar,
  guardarResultadoPruebas,
  iniciarCorrida,
  vistaPruebas,
  type Probador,
} from '@/lib/frevi/corridas';
import { decidirPublicacion } from '@/lib/frevi/regresiones';

const url = process.env.FREVI_DATABASE_URL;

describe.skipIf(!url)('Frevi: pruebas antes de publicar', () => {
  const org = randomUUID();
  const usuario = randomUUID();
  let duenio: postgres.Sql;
  let faqId: string;

  /** Probador falso: falla las preguntas que aparezcan en `fallan`. */
  const probador = (fallan: string[]): Probador => ({
    responder: async (pedido) => ({ texto: `respuesta a ${JSON.stringify(pedido.messages.at(-1)?.content)}`, costoUsd: 0.001 }),
    juzgar: async (prueba) => ({
      veredicto: fallan.includes(prueba.pregunta) ? 'falla' : 'pasa',
      nota: fallan.includes(prueba.pregunta) ? 'Dato equivocado.' : '',
      costoUsd: 0.0005,
    }),
  });

  async function correr(fallan: string[]) {
    const inicio = await conOrganizacion(org, (db) => iniciarCorrida(db, usuario));
    if ('error' in inicio) throw new Error(inicio.error);
    await correrPruebas(org, inicio.corridaId, inicio.contenido, inicio.pruebas, { probador: probador(fallan), concurrencia: 2, hoy: '2026-12-17' });
    return inicio.corridaId;
  }

  async function intentarPublicar(forzar = false, nota: string | null = null) {
    return conOrganizacion(org, async (db) => {
      const d = decidirPublicacion({ ...(await datosParaPublicar(db)), forzar, nota });
      if ('error' in d) return d;
      const n = await publicar(db, usuario, nota);
      await guardarResultadoPruebas(db, n, d.resultado);
      return { numero: n };
    });
  }

  beforeAll(async () => {
    duenio = postgres(url!, { max: 1, prepare: false });
    await conOrganizacion(org, async (db) => {
      await db`insert into frevi_instrucciones (organizacion_id, version, contenido, estado) values (frevi_org_actual(), 1, 'x', 'aprobada')`;
      await db`insert into frevi_pruebas (organizacion_id, codigo, tema, pregunta, debe_decir) values
        (frevi_org_actual(), 'P-001', 'becas', '¿Cuándo cierra la beca?', '15 de marzo'),
        (frevi_org_actual(), 'P-002', 'trámites', '¿Dónde pido el analítico?', 'Alumnado')`;
    });
  });

  afterAll(async () => {
    await duenio`delete from frevi_corridas where organizacion_id = ${org}`;
    await duenio`delete from frevi_publicaciones where organizacion_id = ${org}`;
    await duenio`delete from frevi_pruebas where organizacion_id = ${org}`;
    await duenio`delete from frevi_faq where organizacion_id = ${org}`;
    await duenio`delete from frevi_instrucciones where organizacion_id = ${org}`;
    await duenio.end();
  });

  it('cada ficha aprobada suma su prueba, y se actualiza si la ficha cambia', async () => {
    await conOrganizacion(org, async (db) => {
      faqId = await faqBorrador(db, { tema: 'becas', pregunta: '¿Qué es la beca BASE?', respuesta: 'Una ayuda.', fuente: null });
      await aprobarFaq(db, faqId, usuario);
      faqId = await faqBorrador(db, { tema: 'becas', pregunta: '¿Qué es la beca BASE?', respuesta: 'Una ayuda económica.', fuente: null });
      await aprobarFaq(db, faqId, usuario);
    });
    const filas = await duenio`select codigo, debe_decir from frevi_pruebas where organizacion_id = ${org} and faq_id is not null`;
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ codigo: 'C001' });
    expect(filas[0].debe_decir).toContain('Una ayuda económica.');
  });

  it('sin corrida no publica; con nota sí', async () => {
    expect(await intentarPublicar()).toMatchObject({ puedeForzar: true });
    expect(await intentarPublicar(true, 'Primera versión')).toMatchObject({ numero: 1 });
  });

  it('corre en segundo plano, guarda todo y no deja dos corridas a la vez', async () => {
    const inicio = await conOrganizacion(org, (db) => iniciarCorrida(db, usuario));
    if ('error' in inicio) throw new Error(inicio.error);
    expect(await conOrganizacion(org, (db) => iniciarCorrida(db, usuario))).toMatchObject({ error: expect.stringContaining('en marcha') });
    await correrPruebas(org, inicio.corridaId, inicio.contenido, inicio.pruebas, { probador: probador([]), hoy: '2026-12-17' });
    const v = await conOrganizacion(org, (db) => vistaPruebas(db));
    expect(v.corrida).toMatchObject({ estado: 'terminada', total: 3, hechas: 3 });
    expect(v.corrida?.resumen).toMatchObject({ pasan: 3, fallan: 0 });
    expect(await intentarPublicar()).toMatchObject({ numero: 2 });
  });

  it('frena si una prueba que pasaba ahora falla', async () => {
    // Cambia lo aprobado: la corrida anterior ya no vale.
    await conOrganizacion(org, async (db) => {
      const id = await faqBorrador(db, { tema: 'trámites', pregunta: '¿Dónde pido el analítico?', respuesta: 'En Alumnado.', fuente: null });
      await aprobarFaq(db, id, usuario);
    });
    expect((await conOrganizacion(org, (db) => vistaPruebas(db))).desactualizada).toBe(true);
    expect(await intentarPublicar()).toMatchObject({ puedeForzar: true });

    await correr(['¿Cuándo cierra la beca?']);
    const v = await conOrganizacion(org, (db) => vistaPruebas(db));
    expect(v.regresiones).toEqual(['P-001']);
    expect(v.resultados[0]).toMatchObject({ codigo: 'P-001', veredicto: 'falla', regresion: true });
    const frenado = await intentarPublicar();
    expect('error' in frenado && frenado.error).toContain('P-001');

    // Desactivada la prueba vieja y corridas de nuevo, ya no frena.
    await conOrganizacion(org, (db) => cambiarPrueba(db, v.resultados[0].pruebaId, false));
    await correr([]);
    expect(await intentarPublicar()).toMatchObject({ numero: 3 });
    const [pub] = await duenio`select resultado_pruebas from frevi_publicaciones where organizacion_id = ${org} and numero = 3`;
    expect(pub.resultado_pruebas).toMatchObject({ regresiones: [], pasan: 3 });
  });
});
