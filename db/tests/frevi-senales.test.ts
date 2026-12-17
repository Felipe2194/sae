// Señales automáticas (etapa 1): se guardan una por respuesta y tipo, se
// agrupan por la clave de la pregunta y se cierran juntas.
// Corre contra FREVI_DATABASE_URL (ver frevi-base.test.ts). Sin esa variable se saltea.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { conOrganizacion } from '@/lib/frevi/db-frevi';
import { crearConversacion, guardarPregunta, guardarRespuesta } from '@/lib/frevi/repo';
import { cerrarSenales, registrarSenal, senalesAbiertas, ultimaRespuesta } from '@/lib/frevi/senales-db';
import { faqBorrador, resumen } from '@/lib/frevi/revision';

const url = process.env.FREVI_DATABASE_URL;

const uso = { input_tokens: 10, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };

describe.skipIf(!url)('Frevi: señales automáticas', () => {
  const org = randomUUID();
  const otra = randomUUID();
  const usuario = randomUUID();
  let duenio: postgres.Sql;

  async function charla(pregunta: string, respuesta: string, sinDato: boolean) {
    return conOrganizacion(org, async (db) => {
      const c = await crearConversacion(db, { usuarioId: usuario, canal: 'prueba', modo: 'publicada', publicacionId: null });
      await guardarPregunta(db, c, pregunta);
      const id = await guardarRespuesta(db, c, 'claude-haiku-5-5', { texto: respuesta, uso, costoUsd: 0, stopReason: 'end_turn', sinDato });
      return { conversacion: c, respuesta: id };
    });
  }

  beforeAll(() => {
    duenio = postgres(url!, { max: 1, prepare: false });
  });

  afterAll(async () => {
    await duenio`delete from frevi_conversaciones where organizacion_id in (${org}, ${otra})`;
    await duenio`delete from frevi_faq where organizacion_id in (${org}, ${otra})`;
    await duenio.end();
  });

  it('guarda la clave de la pregunta y la marca de sin dato', async () => {
    const { conversacion } = await charla('Hola, ¿cuándo son las mesas de 2027?', 'No tengo ese dato.', true);
    const filas = await duenio<{ rol: string; clave: string | null; sin_dato: boolean }[]>`
      select rol, clave, sin_dato from frevi_mensajes where conversacion_id = ${conversacion} order by rol`;
    expect(filas).toEqual([
      { rol: 'estudiante', clave: 'cuando son las mesas de 2027', sin_dato: false },
      { rol: 'frevi', clave: null, sin_dato: true },
    ]);
    const ult = await conOrganizacion(org, (db) => ultimaRespuesta(db, conversacion));
    expect(ult?.clave).toBe('cuando son las mesas de 2027');
    expect(ult?.origen).toBe('modelo');
  });

  it('agrupa por clave y no duplica la misma señal', async () => {
    const a = await charla('cuando son las mesas de 2027', 'No tengo ese dato.', true);
    const b = await charla('¿Cuándo son las mesas de 2027?', 'No tengo ese dato.', true);
    await conOrganizacion(org, async (db) => {
      await registrarSenal(db, { mensajeId: a.respuesta, tipo: 'sin_dato', clave: 'cuando son las mesas de 2027' });
      await registrarSenal(db, { mensajeId: a.respuesta, tipo: 'sin_dato', clave: 'cuando son las mesas de 2027' });
      await registrarSenal(db, { mensajeId: b.respuesta, tipo: 'sin_dato', clave: 'cuando son las mesas de 2027' });
      await registrarSenal(db, {
        mensajeId: b.respuesta,
        tipo: 'reformulada',
        clave: 'cuando son las mesas de 2027',
        detalle: 'fechas de examenes 2027',
      });
    });
    const grupos = await conOrganizacion(org, (db) => senalesAbiertas(db));
    expect(grupos).toHaveLength(1);
    expect(grupos[0]).toMatchObject({ clave: 'cuando son las mesas de 2027', total: 3, sinDato: 2, reformuladas: 1 });
    expect(grupos[0].otrasFormas).toEqual(['fechas de examenes 2027']);
    expect(grupos[0].pregunta).toBe('¿Cuándo son las mesas de 2027?');

    // Otra organización no las ve.
    expect(await conOrganizacion(otra, (db) => senalesAbiertas(db))).toEqual([]);

    const n = await conOrganizacion(org, (db) => resumen(db, 7));
    expect(n.senalesAbiertas).toBe(3);
    expect(n.sinDato).toBe(3);
  });

  it('crear la ficha deja las señales como vistas y enlazadas', async () => {
    const cerradas = await conOrganizacion(org, async (db) => {
      const faqId = await faqBorrador(db, {
        tema: 'calendario',
        pregunta: '¿Cuándo son las mesas de 2027?',
        respuesta: 'Todavía no se publicaron.',
        fuente: null,
      });
      return cerrarSenales(db, 'cuando son las mesas de 2027', 'vista', usuario, faqId);
    });
    expect(cerradas).toBe(3);
    expect(await conOrganizacion(org, (db) => senalesAbiertas(db))).toEqual([]);
    const [f] = await duenio<{ n: number }[]>`
      select count(*)::int as n from frevi_senales where organizacion_id = ${org} and faq_id is not null and estado = 'vista'`;
    expect(f.n).toBe(3);
  });
});
