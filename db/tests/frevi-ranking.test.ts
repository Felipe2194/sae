// Ranking semanal y variantes (etapa 2). Corre contra FREVI_DATABASE_URL; sin esa variable se saltea.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { conOrganizacion } from '@/lib/frevi/db-frevi';
import { contenidoActual, crearConversacion, guardarPregunta, guardarRespuesta } from '@/lib/frevi/repo';
import { guardarRespuestaSinModelo } from '@/lib/frevi/uso';
import {
  aprobarVariantes,
  descartarVariantes,
  proponerVariantes,
  rankingSemanal,
  variantesPorAprobar,
} from '@/lib/frevi/ranking-db';
import { aprobarFaq, faqBorrador } from '@/lib/frevi/revision';

const url = process.env.FREVI_DATABASE_URL;
const uso = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };

describe.skipIf(!url)('Frevi: ranking semanal y variantes', () => {
  const org = randomUUID();
  const usuario = randomUUID();
  let duenio: postgres.Sql;
  let faqId: string;

  async function pregunta(texto: string, opciones: { sinDato?: boolean; fijo?: string } = {}) {
    await conOrganizacion(org, async (db) => {
      const c = await crearConversacion(db, { usuarioId: usuario, canal: 'prueba', modo: 'borrador', publicacionId: null });
      await guardarPregunta(db, c, texto);
      if (opciones.fijo) {
        await guardarRespuestaSinModelo(db, { id: randomUUID(), conversacionId: c, texto: 'Hola', origen: 'fijo', motivo: opciones.fijo });
      } else {
        await guardarRespuesta(db, c, 'm', { texto: 'r', uso, costoUsd: 0, stopReason: 'end_turn', sinDato: opciones.sinDato ?? false });
      }
    });
  }

  beforeAll(async () => {
    duenio = postgres(url!, { max: 1, prepare: false });
    await pregunta('¿Cuándo cierra la inscripción a becas?', { sinDato: true });
    await pregunta('cuando cierra la inscripcion a becas');
    await pregunta('Hasta cuándo me puedo inscribir a las becas');
    await pregunta('¿Qué correlativas tiene Análisis Matemático 2?');
    await pregunta('hola', { fijo: 'saludo' });
    await conOrganizacion(org, async (db) => {
      await db`insert into frevi_instrucciones (organizacion_id, version, contenido, estado) values (frevi_org_actual(), 1, 'x', 'aprobada')`;
      faqId = await faqBorrador(db, { tema: 'becas', pregunta: '¿Cuándo cierra la inscripción a becas?', respuesta: 'El 15 de marzo.', fuente: null });
      await aprobarFaq(db, faqId, usuario);
    });
  });

  afterAll(async () => {
    await duenio`delete from frevi_conversaciones where organizacion_id = ${org}`;
    await duenio`delete from frevi_faq where organizacion_id = ${org}`;
    await duenio`delete from frevi_instrucciones where organizacion_id = ${org}`;
    await duenio.end();
  });

  it('agrupa las formas parecidas, cuenta sin dato y deja afuera los saludos', async () => {
    const r = await conOrganizacion(org, (db) => rankingSemanal(db));
    expect(r.map((g) => g.veces)).toEqual([3, 1]);
    expect(r[0]).toMatchObject({ sinDato: 1, ficha: { id: faqId, estado: 'aprobada' } });
    expect(r[0].formasNuevas).toEqual(['Hasta cuándo me puedo inscribir a las becas']);
    expect(r[1].ficha).toBeNull();
  });

  it('las variantes propuestas no cambian la ficha publicada hasta aprobarlas', async () => {
    const nuevas = await conOrganizacion(org, (db) =>
      proponerVariantes(db, faqId, ['Hasta cuándo me puedo inscribir a las becas', '¿Cuándo cierra la inscripción a becas?']),
    );
    expect(nuevas).toBe(1);
    const antes = await conOrganizacion(org, (db) => contenidoActual(db, true));
    expect(antes?.baseMd).not.toContain('Hasta cuándo me puedo inscribir');
    expect(await conOrganizacion(org, (db) => variantesPorAprobar(db))).toHaveLength(1);

    await conOrganizacion(org, (db) => aprobarVariantes(db, faqId, usuario));
    const despues = await conOrganizacion(org, (db) => contenidoActual(db, true));
    expect(despues?.baseMd).toContain('Variantes: Hasta cuándo me puedo inscribir a las becas');
    expect(await conOrganizacion(org, (db) => variantesPorAprobar(db))).toHaveLength(0);

    // Ya no aparece como forma nueva en el ranking.
    const r = await conOrganizacion(org, (db) => rankingSemanal(db));
    expect(r[0].formasNuevas).toEqual([]);
  });

  it('descartar vacía las propuestas', async () => {
    await conOrganizacion(org, async (db) => {
      await proponerVariantes(db, faqId, ['fecha limite becas']);
      await descartarVariantes(db, faqId);
    });
    expect(await conOrganizacion(org, (db) => variantesPorAprobar(db))).toHaveLength(0);
  });
});
