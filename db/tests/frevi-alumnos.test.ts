// Chat público y Bien/Mal de alumnos (etapa 4). Corre contra FREVI_DATABASE_URL; sin esa variable se saltea.
// No llama al modelo: las preguntas que se mandan se contestan sin modelo (saludo).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { conOrganizacion } from '@/lib/frevi/db-frevi';
import { buscarConversacion, crearConversacion, guardarPregunta, guardarRespuesta, publicar } from '@/lib/frevi/repo';
import { contarUso } from '@/lib/frevi/uso';
import { atenderPregunta } from '@/lib/frevi/atender';
import { limitesPublicos } from '@/lib/frevi/guardia';
import { borrarPublicoViejo, guardarMarcaAlumno } from '@/lib/frevi/alumnos';
import { senalesAbiertas } from '@/lib/frevi/senales-db';
import { bandeja, resumen } from '@/lib/frevi/revision';

const url = process.env.FREVI_DATABASE_URL;
const uso = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const huellaA = 'a'.repeat(64);
const huellaB = 'b'.repeat(64);

describe.skipIf(!url)('Frevi: chat público y marcas de alumnos', () => {
  const org = randomUUID();
  let duenio: postgres.Sql;

  /** Una respuesta del modelo en el chat público, con su pregunta. */
  async function respuestaPublica(huella: string, pregunta: string): Promise<string> {
    return conOrganizacion(org, async (db) => {
      const c = await crearConversacion(db, { usuarioId: null, huella, canal: 'publico', modo: 'publicada', publicacionId: null });
      await guardarPregunta(db, c, pregunta);
      const id = randomUUID();
      await guardarRespuesta(db, c, 'm', { texto: 'r', uso, costoUsd: 0, stopReason: 'end_turn', sinDato: false }, id);
      return id;
    });
  }

  beforeAll(async () => {
    duenio = postgres(url!, { max: 1, prepare: false });
    await conOrganizacion(org, async (db) => {
      await db`insert into frevi_instrucciones (organizacion_id, version, contenido, estado) values (frevi_org_actual(), 1, 'x', 'aprobada')`;
      await publicar(db, randomUUID(), 'inicial');
    });
  });

  afterAll(async () => {
    await duenio`delete from frevi_conversaciones where organizacion_id = ${org}`;
    await duenio`delete from frevi_bloqueos where organizacion_id = ${org}`;
    await duenio`delete from frevi_publicaciones where organizacion_id = ${org}`;
    await duenio`delete from frevi_instrucciones where organizacion_id = ${org}`;
    await duenio.end();
  });

  it('una pregunta pública guarda la huella, sin usuario, y siempre en la versión publicada', async () => {
    const req = new Request('http://x/api/frevi-alumnos/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pregunta: 'hola', modo: 'borrador' }),
    });
    const r = await atenderPregunta(req, { organizacionId: org, quien: { huella: huellaA }, canal: 'publico', limites: limitesPublicos({}) });
    expect(r.status).toBe(200);
    expect(r.headers.get('x-frevi-origen')).toBe('fijo');
    const id = r.headers.get('x-frevi-conversacion')!;
    const [c] = await duenio`select canal, modo, usuario_id, huella from frevi_conversaciones where id = ${id}`;
    expect(c).toEqual({ canal: 'publico', modo: 'publicada', usuario_id: null, huella: huellaA });

    // La conversación es solo de esa huella.
    expect(await conOrganizacion(org, (db) => buscarConversacion(db, id, { huella: huellaB }))).toBeNull();
    expect(await conOrganizacion(org, (db) => buscarConversacion(db, id, { huella: huellaA }))).toMatchObject({ id });
  });

  it('los límites se cuentan por huella', async () => {
    const a = await conOrganizacion(org, (db) => contarUso(db, { quien: { huella: huellaA }, conversacionId: null, rafagaSegundos: 10 }));
    const b = await conOrganizacion(org, (db) => contarUso(db, { quien: { huella: huellaB }, conversacionId: null, rafagaSegundos: 10 }));
    expect(a.ultimaHora).toBe(1);
    expect(b.ultimaHora).toBe(0);
  });

  it('un alumno marca solo respuestas de su huella, una vez por respuesta', async () => {
    const id = await respuestaPublica(huellaA, '¿Cuándo cierra la beca de transporte?');
    expect(await conOrganizacion(org, (db) => guardarMarcaAlumno(db, huellaB, { mensajeId: id, bien: false, motivo: 'otro' }))).toBe(false);
    await conOrganizacion(org, async (db) => {
      expect(await guardarMarcaAlumno(db, huellaA, { mensajeId: id, bien: false, motivo: 'incompleta' })).toBe(true);
      expect(await guardarMarcaAlumno(db, huellaA, { mensajeId: id, bien: false, motivo: 'otro' })).toBe(true);
    });
    const filas = await duenio`select origen, usuario_id, tipo_problema from frevi_feedback where mensaje_id = ${id}`;
    expect(filas).toEqual([{ origen: 'alumno', usuario_id: null, tipo_problema: 'otro' }]);
    // Un Mal suelto no llega a Señales ni a la bandeja del equipo.
    expect((await conOrganizacion(org, (db) => senalesAbiertas(db))).map((g) => g.clave)).not.toContain(
      'cuando cierra la beca de transporte',
    );
    expect(await conOrganizacion(org, (db) => bandeja(db))).toHaveLength(0);
  });

  it('con dos Mal, o con un dato viejo, el grupo aparece en Señales', async () => {
    const otra = await respuestaPublica(huellaB, 'cuando cierra la beca de transporte');
    await conOrganizacion(org, (db) => guardarMarcaAlumno(db, huellaB, { mensajeId: otra, bien: false, motivo: 'no_entendio' }));
    const grupos = await conOrganizacion(org, (db) => senalesAbiertas(db));
    expect(grupos.find((g) => g.alumnos === 2)).toBeTruthy();

    const viejo = await respuestaPublica(huellaB, '¿Dónde queda la secretaría de becas?');
    await conOrganizacion(org, (db) => guardarMarcaAlumno(db, huellaB, { mensajeId: viejo, bien: false, motivo: 'dato_viejo' }));
    const g = (await conOrganizacion(org, (db) => senalesAbiertas(db))).find((x) => x.datoViejo);
    expect(g).toMatchObject({ alumnos: 1, otrasFormas: [] });

    // Si el alumno cambia a Bien, su señal se va.
    await conOrganizacion(org, (db) => guardarMarcaAlumno(db, huellaB, { mensajeId: viejo, bien: true, motivo: null }));
    expect((await conOrganizacion(org, (db) => senalesAbiertas(db))).find((x) => x.datoViejo)).toBeUndefined();

    const n = await conOrganizacion(org, (db) => resumen(db, 7));
    expect(n).toMatchObject({ alumnosMal: 2, alumnosBien: 1, marcasMal: 0, pendientes: 0 });
  });

  it('el borrado a los 90 días se lleva solo lo público viejo', async () => {
    const vieja = await respuestaPublica(huellaA, 'pregunta vieja');
    await duenio`update frevi_conversaciones set creado_el = now() - interval '91 days'
                 where id = (select conversacion_id from frevi_mensajes where id = ${vieja})`;
    const prueba = await conOrganizacion(org, (db) =>
      crearConversacion(db, { usuarioId: randomUUID(), canal: 'prueba', modo: 'publicada', publicacionId: null }),
    );
    await duenio`update frevi_conversaciones set creado_el = now() - interval '200 days' where id = ${prueba}`;
    expect(await conOrganizacion(org, (db) => borrarPublicoViejo(db, 90))).toBe(1);
    const [{ n }] = await duenio`select count(*)::int as n from frevi_conversaciones where organizacion_id = ${org}`;
    expect(n).toBe(5); // 4 públicas recientes + la del equipo
  });
});
