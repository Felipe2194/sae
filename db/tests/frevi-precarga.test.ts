// Precarga diaria contra Postgres de verdad, con un modelo de mentira.
// Corre contra FREVI_DATABASE_URL (ver frevi-base.test.ts). Sin esa variable se saltea.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { conOrganizacion } from '@/lib/frevi/db-frevi';
import { crearConversacion, guardarPregunta } from '@/lib/frevi/repo';
import { buscarGuardada, claveContenido, descartarPorMensaje, guardadasVigentes } from '@/lib/frevi/guardadas';
import { borrarPrecargaVieja, correrPrecarga } from '@/lib/frevi/precarga';
import { contarUso, guardarRespuestaSinModelo } from '@/lib/frevi/uso';
import { claveComparacion } from '@/lib/frevi/normalizar';
import type { ResultadoChat } from '@/lib/frevi/chat';

const url = process.env.FREVI_DATABASE_URL;
const uso = { input_tokens: 10, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const h = (c: string) => c.repeat(64);
const env = { FREVI_PRECARGA: '1', FREVI_CACHE_RESPUESTAS: '1', FREVI_TOPE_DIARIO_USD: '10' };

const BASE = `<pregunta_frecuente tema="tramites" estado="aprobada">
Pregunta: ¿Cómo saco el certificado de alumno regular?
Respuesta: Desde el SysAcad.
</pregunta_frecuente>`;

describe.skipIf(!url)('Frevi: precarga diaria', () => {
  const org = randomUUID();
  let duenio: postgres.Sql;
  let publicacion: string;
  const preguntadas: string[] = [];

  const responder = async (pedido: { messages: { content: unknown }[] }): Promise<ResultadoChat> => {
    const pregunta = String(pedido.messages.at(-1)!.content);
    preguntadas.push(pregunta);
    const sinDato = pregunta.includes('comedor');
    return { texto: sinDato ? 'No tengo ese dato.' : `Respuesta a: ${pregunta}`, uso, costoUsd: 0.0005, stopReason: 'end_turn', sinDato };
  };

  async function preguntaDeAlumno(texto: string, veces: number) {
    await conOrganizacion(org, async (db) => {
      for (let i = 0; i < veces; i++) {
        const c = await crearConversacion(db, { usuarioId: null, canal: 'publico', modo: 'publicada', publicacionId: publicacion, huella: h('a'), red: h('b') });
        await guardarPregunta(db, c, texto);
        await guardarRespuestaSinModelo(db, { id: randomUUID(), conversacionId: c, texto: 'x', origen: 'limite', motivo: null });
      }
    });
  }

  beforeAll(async () => {
    duenio = postgres(url!, { max: 1, prepare: false });
    const [i] = await duenio<{ id: string }[]>`
      insert into frevi_instrucciones (organizacion_id, version, contenido, estado)
      values (${org}, 1, 'x', 'aprobada') returning id`;
    const [p] = await duenio<{ id: string }[]>`
      insert into frevi_publicaciones (organizacion_id, numero, instrucciones_id, instrucciones, base_md)
      values (${org}, 1, ${i.id}, 'x', ${BASE}) returning id`;
    publicacion = p.id;
    await duenio`
      insert into frevi_faq (organizacion_id, tema, pregunta, respuesta_md, estado, variantes_propuestas) values
        (${org}, 'tramites', '¿Cómo saco el certificado de alumno regular?', 'Desde el SysAcad.', 'aprobada',
         ${['hasta qué día me puedo anotar a las mesas', 'certificado de alumno regular']}),
        (${org}, 'becas', 'beca en borrador', null, 'borrador', ${['qué pasa con la beca del borrador']})`;
    await preguntaDeAlumno('¿Cuándo cierran las inscripciones?', 4);
    await preguntaDeAlumno('¿Cuánto sale el comedor?', 3);
    await preguntaDeAlumno('pregunta rara', 1);
    await preguntaDeAlumno('¿Cómo saco el certificado de alumno regular?', 5);
  });

  afterAll(async () => {
    for (const t of ['frevi_respuestas_guardadas', 'frevi_conversaciones', 'frevi_faq', 'frevi_publicaciones', 'frevi_instrucciones']) {
      await duenio`delete from ${duenio(t)} where organizacion_id = ${org}`;
    }
    await duenio.end();
  });

  it('apagada no hace nada', async () => {
    const r = await correrPrecarga(org, { env: {}, responder });
    expect(r.nota).toMatch(/apagada/);
    expect(preguntadas).toEqual([]);
  });

  it('precarga las más hechas y las propuestas de fichas aprobadas, y saltea fichas en borrador y preguntas frecuentes', async () => {
    const r = await correrPrecarga(org, { env, responder });
    expect(preguntadas).toEqual([
      '¿Cuándo cierran las inscripciones?',
      '¿Cuánto sale el comedor?',
      // Propuesta todavía sin aprobar: no sale por la pregunta frecuente, así que se precarga.
      'certificado de alumno regular',
      'hasta qué día me puedo anotar a las mesas',
    ]);
    // La del comedor quedó sin dato: se respondió pero no se guarda para otros.
    expect(r).toMatchObject({ candidatas: 4, respondidas: 4, guardadas: 3, sinDato: 1, corte: null });

    const lista = await conOrganizacion(org, (db) => guardadasVigentes(db));
    expect(lista.every((g) => g.origen === 'precarga')).toBe(true);
    expect(lista.map((g) => g.pregunta).sort()).toEqual(
      ['certificado de alumno regular', '¿Cuándo cierran las inscripciones?', 'hasta qué día me puedo anotar a las mesas'].sort(),
    );
  });

  it('el gasto de la precarga cuenta para el tope del día y no aparece como conversación de alumnos', async () => {
    const conteo = await conOrganizacion(org, (db) =>
      contarUso(db, { quien: { huella: h('z') }, conversacionId: null, rafagaSegundos: 10 }),
    );
    expect(conteo.gastoHoyUsd).toBeCloseTo(0.002, 6);
    const [c] = await duenio`select count(*)::int as n from frevi_conversaciones where organizacion_id = ${org} and canal = 'precarga'`;
    expect(c.n).toBe(1);
  });

  it('otra forma de escribir la misma pregunta recibe la precargada', async () => {
    const clave = claveComparacion('che, me decís cuando cierran inscripciones?');
    const g = await conOrganizacion(org, (db) => buscarGuardada(db, publicacion, clave));
    expect(g?.texto).toBe('Respuesta a: ¿Cuándo cierran las inscripciones?');
    expect(claveContenido(clave)).toBe('cuando cierran inscripcion');
    // Pero una pregunta distinta no.
    expect(await conOrganizacion(org, (db) => buscarGuardada(db, publicacion, claveComparacion('dónde son las inscripciones')))).toBeNull();
  });

  it('una segunda corrida el mismo día no repite lo que ya está guardado', async () => {
    preguntadas.length = 0;
    const r = await correrPrecarga(org, { env, responder });
    // Solo vuelve a probar la del comedor, que no quedó guardada.
    expect(preguntadas).toEqual(['¿Cuánto sale el comedor?']);
    expect(r.guardadas).toBe(0);
  });

  it('respeta su tope de gasto', async () => {
    preguntadas.length = 0;
    const r = await correrPrecarga(org, { env: { ...env, FREVI_PRECARGA_TOPE_USD: '0.002' }, responder });
    expect(r.corte).toBe('tope_precarga');
    expect(preguntadas).toEqual([]);
  });

  it('un Mal sobre la precargada la descarta', async () => {
    const servida = await conOrganizacion(org, async (db) => {
      const g = await buscarGuardada(db, publicacion, claveComparacion('¿Cuándo cierran las inscripciones?'));
      const c = await crearConversacion(db, { usuarioId: null, canal: 'publico', modo: 'publicada', publicacionId: publicacion, huella: h('c'), red: h('b') });
      const id = randomUUID();
      await guardarRespuestaSinModelo(db, { id, conversacionId: c, texto: g!.texto, origen: 'guardada', motivo: null, guardadaId: g!.id });
      return id;
    });
    await conOrganizacion(org, (db) => descartarPorMensaje(db, servida, 'mal_alumno'));
    expect(await conOrganizacion(org, (db) => buscarGuardada(db, publicacion, claveComparacion('cuando cierran inscripciones')))).toBeNull();
  });

  it('el cron borra las conversaciones de la precarga viejas', async () => {
    await duenio`update frevi_conversaciones set creado_el = now() - interval '100 days' where organizacion_id = ${org} and canal = 'precarga'`;
    expect(await conOrganizacion(org, (db) => borrarPrecargaVieja(db, 90))).toBeGreaterThanOrEqual(1);
  });
});
