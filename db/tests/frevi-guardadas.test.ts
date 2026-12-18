// Respuestas guardadas y topes de red / modelo contra Postgres de verdad.
// Corre contra FREVI_DATABASE_URL (ver frevi-base.test.ts). Sin esa variable se saltea.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { conOrganizacion } from '@/lib/frevi/db-frevi';
import { crearConversacion, guardarPregunta, guardarRespuesta, guardarTiempos } from '@/lib/frevi/repo';
import {
  borrarGuardadasViejas,
  buscarGuardada,
  cambiarEstadoGuardada,
  configGuardadas,
  descartarPorMensaje,
  guardadasVigentes,
  guardarParaOtros,
} from '@/lib/frevi/guardadas';
import { contarUso, guardarRespuestaSinModelo } from '@/lib/frevi/uso';

const url = process.env.FREVI_DATABASE_URL;
const uso = { input_tokens: 10, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const config = configGuardadas({ FREVI_CACHE_RESPUESTAS: '1' });
const h = (c: string) => c.repeat(64);

describe.skipIf(!url)('Frevi: respuestas guardadas y topes', () => {
  const org = randomUUID();
  const otra = randomUUID();
  let duenio: postgres.Sql;
  let publicacion: string;
  let publicacionOtra: string;

  async function publicacionDe(o: string) {
    const [i] = await duenio<{ id: string }[]>`
      insert into frevi_instrucciones (organizacion_id, version, contenido, estado)
      values (${o}, 1, 'x', 'aprobada') returning id`;
    const [p] = await duenio<{ id: string }[]>`
      insert into frevi_publicaciones (organizacion_id, numero, instrucciones_id, instrucciones, base_md)
      values (${o}, 1, ${i.id}, 'x', 'base') returning id`;
    return p.id;
  }

  async function respuestaDelModelo(texto: string) {
    return conOrganizacion(org, async (db) => {
      const c = await crearConversacion(db, { usuarioId: null, canal: 'publico', modo: 'publicada', publicacionId: publicacion, huella: h('a'), red: h('b') });
      await guardarPregunta(db, c, '¿Cuándo cierra la beca?');
      const id = await guardarRespuesta(db, c, 'claude-haiku-5-5', { texto, uso, costoUsd: 0.0005, stopReason: 'end_turn', sinDato: false });
      return { conversacion: c, id };
    });
  }

  beforeAll(async () => {
    duenio = postgres(url!, { max: 1, prepare: false });
    publicacion = await publicacionDe(org);
    publicacionOtra = await publicacionDe(otra);
  });

  afterAll(async () => {
    for (const t of ['frevi_respuestas_guardadas', 'frevi_conversaciones', 'frevi_publicaciones', 'frevi_instrucciones']) {
      await duenio`delete from ${duenio(t)} where organizacion_id in (${org}, ${otra})`;
    }
    await duenio.end();
  });

  it('guarda, sirve, cuenta usos y no se ve desde otra organización', async () => {
    const r = await respuestaDelModelo('Cierra el 20 de marzo.');
    await conOrganizacion(org, (db) =>
      guardarParaOtros(db, { publicacionId: publicacion, clave: 'cuando cierra beca', mensajeId: r.id, pregunta: '¿Cuándo cierra la beca?', texto: 'Cierra el 20 de marzo.', config }),
    );
    // Una segunda respuesta para la misma clave no pisa la vigente.
    await conOrganizacion(org, (db) =>
      guardarParaOtros(db, { publicacionId: publicacion, clave: 'cuando cierra beca', mensajeId: r.id, pregunta: 'otra', texto: 'Otra cosa.', config }),
    );
    const g = await conOrganizacion(org, (db) => buscarGuardada(db, publicacion, 'cuando cierra beca'));
    expect(g?.texto).toBe('Cierra el 20 de marzo.');
    await conOrganizacion(org, (db) => buscarGuardada(db, publicacion, 'cuando cierra beca'));
    const [fila] = await duenio`select usos from frevi_respuestas_guardadas where id = ${g!.id}`;
    expect(fila.usos).toBe(2);

    expect(await conOrganizacion(otra, (db) => buscarGuardada(db, publicacion, 'cuando cierra beca'))).toBeNull();
    expect(await conOrganizacion(otra, (db) => guardadasVigentes(db))).toEqual([]);
    // Otra publicación no ve la guardada: al publicar de nuevo arranca vacía.
    expect(await conOrganizacion(org, (db) => buscarGuardada(db, publicacionOtra, 'cuando cierra beca'))).toBeNull();
  });

  it('con revisión queda pendiente y no se sirve hasta aprobarla', async () => {
    const r = await respuestaDelModelo('Tenés que ir a la SAE.');
    const conRevision = configGuardadas({ FREVI_CACHE_RESPUESTAS: '1', FREVI_CACHE_REVISION: '1' });
    await conOrganizacion(org, (db) =>
      guardarParaOtros(db, { publicacionId: publicacion, clave: 'donde tramito', mensajeId: r.id, pregunta: '¿Dónde tramito?', texto: 'Tenés que ir a la SAE.', config: conRevision }),
    );
    expect(await conOrganizacion(org, (db) => buscarGuardada(db, publicacion, 'donde tramito'))).toBeNull();
    const lista = await conOrganizacion(org, (db) => guardadasVigentes(db));
    const pendiente = lista.find((x) => x.estado === 'pendiente')!;
    expect(pendiente.pregunta).toBe('¿Dónde tramito?');
    expect(await conOrganizacion(org, (db) => cambiarEstadoGuardada(db, pendiente.id, 'activa', randomUUID()))).toBe(true);
    expect((await conOrganizacion(org, (db) => buscarGuardada(db, publicacion, 'donde tramito')))?.texto).toBe('Tenés que ir a la SAE.');
  });

  it('un Mal sobre la respuesta servida la descarta, y después se puede volver a guardar', async () => {
    const r = await respuestaDelModelo('Respuesta equivocada.');
    await conOrganizacion(org, (db) =>
      guardarParaOtros(db, { publicacionId: publicacion, clave: 'cuanto sale', mensajeId: r.id, pregunta: '¿Cuánto sale?', texto: 'Respuesta equivocada.', config }),
    );
    // Se sirve en otra conversación y el alumno la marca Mal en ese mensaje.
    const servida = await conOrganizacion(org, async (db) => {
      const g = await buscarGuardada(db, publicacion, 'cuanto sale');
      const c = await crearConversacion(db, { usuarioId: null, canal: 'publico', modo: 'publicada', publicacionId: publicacion, huella: h('c'), red: h('b') });
      const id = randomUUID();
      await guardarRespuestaSinModelo(db, { id, conversacionId: c, texto: g!.texto, origen: 'guardada', motivo: null, guardadaId: g!.id });
      return id;
    });
    await conOrganizacion(org, (db) => descartarPorMensaje(db, servida, 'mal_alumno'));
    expect(await conOrganizacion(org, (db) => buscarGuardada(db, publicacion, 'cuanto sale'))).toBeNull();

    const nueva = await respuestaDelModelo('Es gratis.');
    await conOrganizacion(org, (db) =>
      guardarParaOtros(db, { publicacionId: publicacion, clave: 'cuanto sale', mensajeId: nueva.id, pregunta: '¿Cuánto sale?', texto: 'Es gratis.', config }),
    );
    expect((await conOrganizacion(org, (db) => buscarGuardada(db, publicacion, 'cuanto sale')))?.texto).toBe('Es gratis.');
  });

  it('las vencidas no se sirven y el cron las borra', async () => {
    const r = await respuestaDelModelo('Vieja.');
    await conOrganizacion(org, (db) =>
      guardarParaOtros(db, { publicacionId: publicacion, clave: 'vieja', mensajeId: r.id, pregunta: 'vieja', texto: 'Vieja.', config }),
    );
    await duenio`update frevi_respuestas_guardadas set vence_el = now() - interval '10 days' where organizacion_id = ${org} and clave = 'vieja'`;
    expect(await conOrganizacion(org, (db) => buscarGuardada(db, publicacion, 'vieja'))).toBeNull();
    expect(await conOrganizacion(org, (db) => borrarGuardadasViejas(db, 7))).toBe(1);
  });

  it('guarda los tiempos de la respuesta', async () => {
    const r = await respuestaDelModelo('Rápida.');
    await conOrganizacion(org, (db) => guardarTiempos(db, r.id, { msPrimerTexto: 900, msTotal: 4200 }));
    const [m] = await duenio`select ms_primer_texto, ms_total from frevi_mensajes where id = ${r.id}`;
    expect([m.ms_primer_texto, m.ms_total]).toEqual([900, 4200]);
  });

  it('cuenta por red aunque cada alumno tenga su dispositivo, y cuenta llamadas al modelo', async () => {
    const conteo = await conOrganizacion(org, (db) =>
      contarUso(db, { quien: { huella: h('d'), red: h('b') }, conversacionId: null, rafagaSegundos: 10 }),
    );
    expect(conteo.ultimoMinuto).toBe(0);
    expect(conteo.redUltimoMinuto).toBeGreaterThanOrEqual(5);
    expect(conteo.redUltimaHora).toBe(conteo.redUltimoMinuto);
    expect(conteo.modeloUltimoMinuto).toBeGreaterThanOrEqual(5);

    const otraRed = await conOrganizacion(org, (db) =>
      contarUso(db, { quien: { huella: h('d'), red: h('e') }, conversacionId: null, rafagaSegundos: 10 }),
    );
    expect(otraRed.redUltimoMinuto).toBe(0);
  });

  it('la red solo se guarda en el chat público y con forma de huella', async () => {
    await expect(
      conOrganizacion(org, (db) =>
        crearConversacion(db, { usuarioId: randomUUID(), canal: 'prueba', modo: 'publicada', publicacionId: null, red: h('b') }),
      ),
    ).rejects.toThrow();
  });
});
