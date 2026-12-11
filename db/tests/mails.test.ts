// Módulo Mails (062_mails.sql): permisos, cola y disparadores.
// Requiere Postgres local con las migraciones aplicadas. npm test

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { sql, withUser } from '@/lib/db';
import { procesarCola } from '@/lib/mails/cola';
import { dispararEvento, insertarEnvios } from '@/lib/mails/encolar';
import { ErrorPermanente, ErrorTemporal, type Proveedor } from '@/lib/mails/proveedores';

type ConId = { id: string };

describe('Mails', () => {
  const sufijo = randomUUID().slice(0, 8);
  let org: ConId;
  let otraOrg: ConId;
  let editor: ConId;
  let lector: ConId;
  let sinPermiso: ConId;
  let editorSeminario: ConId;
  let otroEditor: ConId;
  let alumno: ConId;

  beforeAll(async () => {
    process.env.MAIL_POR_MINUTO = '30';
    [org] = await sql<ConId[]>`
      insert into organizacion (nombre, slug) values (${'Mails ' + sufijo}, ${'mails-' + sufijo}) returning id
    `;
    [otraOrg] = await sql<ConId[]>`
      insert into organizacion (nombre, slug) values (${'Mails otra ' + sufijo}, ${'mails-otra-' + sufijo}) returning id
    `;
    const usuario = async (o: ConId, apodo: string) => {
      const [u] = await sql<ConId[]>`
        insert into usuario (organizacion_id, nombre, email, password_hash, rol, estado)
        values (${o.id}, ${apodo}, ${`mails-${apodo}-${sufijo}@test.local`}, 'x', 'miembro', 'activo')
        returning id
      `;
      return u;
    };
    editor = await usuario(org, 'editor');
    lector = await usuario(org, 'lector');
    sinPermiso = await usuario(org, 'sin');
    editorSeminario = await usuario(org, 'seminario');
    otroEditor = await usuario(otraOrg, 'otro');
    await sql`
      insert into usuario_permiso (usuario_id, organizacion_id, modulo, nivel) values
        (${editor.id}, ${org.id}, 'mails', 'editor'),
        (${lector.id}, ${org.id}, 'mails', 'lector'),
        (${editorSeminario.id}, ${org.id}, 'seminario', 'editor'),
        (${otroEditor.id}, ${otraOrg.id}, 'mails', 'editor')
    `;
    [alumno] = await sql<ConId[]>`
      insert into estudiante (organizacion_id, dni, apellido, nombre, email)
      values (${org.id}, '41000001', 'Gómez', 'Ana', 'ana@ejemplo.com') returning id
    `;
  });

  afterAll(async () => {
    await sql`delete from mail_envio where organizacion_id in (${org.id}, ${otraOrg.id})`;
    await sql`delete from mail_tanda where organizacion_id in (${org.id}, ${otraOrg.id})`;
    await sql`delete from mail_disparador where organizacion_id in (${org.id}, ${otraOrg.id})`;
    await sql`delete from mail_plantilla where organizacion_id in (${org.id}, ${otraOrg.id})`;
    await sql`delete from estudiante where organizacion_id in (${org.id}, ${otraOrg.id})`;
    await sql`delete from usuario where organizacion_id in (${org.id}, ${otraOrg.id})`;
    await sql`delete from organizacion where id in (${org.id}, ${otraOrg.id})`;
    await sql.end();
  });

  const envio = (para: string, extra: Partial<Parameters<typeof insertarEnvios>[1][number]> = {}) => ({
    tandaId: null,
    plantilla: null,
    modulo: 'general' as const,
    motivo: 'individual' as const,
    estudianteId: alumno.id,
    destinatario: para,
    asunto: 'Asunto',
    texto: 'Hola',
    html: '<p>Hola</p>',
    ...extra,
  });

  it('solo un editor de Mails crea plantillas; sin permiso no se ve nada', async () => {
    await withUser(editor.id, (tx) => tx`
      insert into mail_plantilla (organizacion_id, nombre, asunto, cuerpo)
      values (mi_organizacion_id(), 'General', 'A', 'B')
    `);
    await expect(
      withUser(lector.id, (tx) => tx`
        insert into mail_plantilla (organizacion_id, nombre, asunto, cuerpo)
        values (mi_organizacion_id(), 'Otra', 'A', 'B')
      `),
    ).rejects.toThrow(/row-level security/);
    expect(await withUser(lector.id, (tx) => tx`select id from mail_plantilla`)).toHaveLength(1);
    expect(await withUser(sinPermiso.id, (tx) => tx`select id from mail_plantilla`)).toHaveLength(0);
    expect(await withUser(otroEditor.id, (tx) => tx`select id from mail_plantilla`)).toHaveLength(0);
    // Una plantilla general no la ve quien solo tiene Seminario.
    expect(await withUser(editorSeminario.id, (tx) => tx`select id from mail_plantilla`)).toHaveLength(0);
  });

  it('los envíos los crea un editor (o el del módulo), y nadie los modifica desde la app', async () => {
    const n = await withUser(editor.id, (tx) => insertarEnvios(tx, [envio('a@ejemplo.com')]));
    expect(n).toBe(1);
    await expect(
      withUser(lector.id, (tx) => insertarEnvios(tx, [envio('b@ejemplo.com')])),
    ).rejects.toThrow(/row-level security/);
    // Un editor de Seminario puede encolar mails del seminario, no generales.
    await withUser(editorSeminario.id, (tx) =>
      insertarEnvios(tx, [envio('c@ejemplo.com', { modulo: 'seminario' })]),
    );
    await expect(
      withUser(editorSeminario.id, (tx) => insertarEnvios(tx, [envio('d@ejemplo.com')])),
    ).rejects.toThrow(/row-level security/);
    // La cola es del sistema: sae_app no tiene UPDATE ni DELETE.
    await expect(
      withUser(editor.id, (tx) => tx`update mail_envio set estado = 'enviado'`),
    ).rejects.toThrow(/permission denied/);
    await expect(withUser(editor.id, (tx) => tx`delete from mail_envio`)).rejects.toThrow(
      /permission denied/,
    );
    // Quien tiene Seminario ve en la ficha los mails del seminario, no los generales.
    const vistos = await withUser(editorSeminario.id, (tx) => tx<{ destinatario: string }[]>`
      select destinatario from mail_envio
    `);
    expect(vistos.map((v) => v.destinatario)).toEqual(['c@ejemplo.com']);
    await sql`delete from mail_envio where organizacion_id = ${org.id}`;
  });

  it('la cola manda, reintenta los errores temporales y marca fallidos los permanentes', async () => {
    await withUser(editor.id, (tx) =>
      insertarEnvios(tx, [
        envio('ok@ejemplo.com'),
        envio('temporal@ejemplo.com'),
        envio('malo@ejemplo.com'),
      ]),
    );
    const mandados: string[] = [];
    const falso: Proveedor = {
      nombre: 'prueba',
      async enviar(m) {
        if (m.para.startsWith('temporal')) throw new ErrorTemporal('Microsoft caído');
        if (m.para.startsWith('malo')) throw new ErrorPermanente('Casilla inexistente');
        mandados.push(m.para);
        return { mensajeId: `x:${m.envioId}`, simulado: false };
      },
    };
    await procesarCola({ proveedor: falso });
    expect(mandados).toContain('ok@ejemplo.com');

    const estados = await sql<{ destinatario: string; estado: string; intentos: number; mensaje_id: string | null }[]>`
      select destinatario, estado, intentos, mensaje_id from mail_envio
      where organizacion_id = ${org.id} order by destinatario
    `;
    const por = Object.fromEntries(estados.map((e) => [e.destinatario, e]));
    expect(por['ok@ejemplo.com'].estado).toBe('enviado');
    expect(por['ok@ejemplo.com'].mensaje_id).toMatch(/^x:/);
    expect(por['temporal@ejemplo.com'].estado).toBe('pendiente');
    expect(por['temporal@ejemplo.com'].intentos).toBe(1);
    expect(por['malo@ejemplo.com'].estado).toBe('fallido');

    // El que espera reintento no se vuelve a tomar antes de tiempo.
    mandados.length = 0;
    await procesarCola({ proveedor: falso });
    expect(mandados).toHaveLength(0);
    await sql`delete from mail_envio where organizacion_id = ${org.id}`;
  });

  it('respeta el máximo por minuto', async () => {
    process.env.MAIL_POR_MINUTO = '2';
    try {
      await withUser(editor.id, (tx) =>
        insertarEnvios(tx, [envio('1@ejemplo.com'), envio('2@ejemplo.com'), envio('3@ejemplo.com')]),
      );
      const mandados: string[] = [];
      const falso: Proveedor = {
        nombre: 'prueba',
        async enviar(m) {
          mandados.push(m.para);
          return { mensajeId: null, simulado: true };
        },
      };
      await procesarCola({ proveedor: falso });
      await procesarCola({ proveedor: falso });
      expect(mandados.length).toBeLessThanOrEqual(2);
    } finally {
      process.env.MAIL_POR_MINUTO = '30';
      await sql`delete from mail_envio where organizacion_id = ${org.id}`;
    }
  });

  it('un evento manda su plantilla una sola vez por alumno', async () => {
    const [p] = await withUser(editor.id, (tx) => tx<ConId[]>`
      insert into mail_plantilla (organizacion_id, modulo, nombre, asunto, cuerpo)
      values (mi_organizacion_id(), 'seminario', 'Autogestión', 'Hola {{nombre}}', 'Usuario: {{autogestion_usuario}}')
      returning id
    `);
    const datos = {
      evento: 'seminario.autogestion_creada' as const,
      alumno: {
        id: alumno.id,
        dni: '41000001',
        apellido: 'Gómez',
        nombre: 'Ana',
        legajo: null,
        carrera: null,
        email: 'ana@ejemplo.com',
      },
      contexto: { autogestion_usuario: '41000001' },
      clave: alumno.id,
    };
    // Sin disparador configurado no manda nada.
    expect(await withUser(editorSeminario.id, (tx) => dispararEvento(tx, datos))).toBe('sin_plantilla');

    await withUser(editor.id, (tx) => tx`
      insert into mail_disparador (organizacion_id, evento, plantilla_id)
      values (mi_organizacion_id(), 'seminario.autogestion_creada', ${p.id})
    `);
    expect(await withUser(editorSeminario.id, (tx) => dispararEvento(tx, datos))).toBe('encolado');
    expect(await withUser(editorSeminario.id, (tx) => dispararEvento(tx, datos))).toBe('ya_enviado');

    const [e] = await sql<{ asunto: string; cuerpo_texto: string; motivo: string; disparado_por: string }[]>`
      select asunto, cuerpo_texto, motivo, disparado_por from mail_envio where organizacion_id = ${org.id}
    `;
    expect(e.asunto).toBe('Hola Ana');
    expect(e.cuerpo_texto).toBe('Usuario: 41000001');
    expect(e.motivo).toBe('automatico');
    expect(e.disparado_por).toBe(editorSeminario.id);
  });
});
