"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sql, withUser } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, requirePermiso } from "@/lib/sesion";
import { armarMail, type MailArmado } from "@/lib/mails/armar";
import { procesarCola } from "@/lib/mails/cola";
import { insertarEnvios, type EnvioNuevo, type PlantillaFila } from "@/lib/mails/encolar";
import { esEventoMail } from "@/lib/mails/eventos";
import { ErrorDePlantilla, parsear } from "@/lib/mails/plantilla";
import { PLANTILLAS_SUGERIDAS } from "@/lib/mails/sugeridas";
import {
  ALUMNO_EJEMPLO,
  CONTEXTO_EJEMPLO_MODULO,
  contextoAlumno,
  validarEmail,
  type AlumnoMail,
  type ModuloMail,
} from "@/lib/mails/variables";
import type { Contexto } from "@/lib/mails/plantilla";
import { contextosSeminarioPorEstudiante } from "@/lib/seminario/cargar";
import type { EnvioDetalle, EnvioFila, FiltroDestinatarios } from "./tipos";

// Las validaciones esperables vuelven como { error } (en producción Next
// oculta el mensaje de un throw). Los permisos tiran ErrorDeUsuario.
type Resultado<T = object> = ({ ok: true } & T) | { error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const MODULOS: ModuloMail[] = ["general", "seminario", "becas"];
const esModulo = (v: unknown): v is ModuloMail => MODULOS.includes(v as ModuloMail);
const codigoPg = (e: unknown) => (e as { code?: string } | null)?.code;

// Más de esto en una sola tanda es casi seguro un filtro mal puesto.
const MAX_TANDA = 3000;

function validarFuente(asunto: string, cuerpo: string): string | null {
  try {
    parsear(asunto);
  } catch (e) {
    return e instanceof ErrorDePlantilla ? `Asunto: ${e.message}` : "El asunto no es válido.";
  }
  try {
    parsear(cuerpo);
  } catch (e) {
    return e instanceof ErrorDePlantilla ? `Cuerpo: ${e.message}` : "El cuerpo no es válido.";
  }
  return null;
}

// Después de encolar: procesar un primer tramo apenas responde la acción,
// sin hacer esperar a quien envió.
function procesarDespues() {
  after(async () => {
    try {
      await procesarCola();
    } catch (e) {
      logger.error("procesarCola (after) falló", { error: e instanceof Error ? e.message : String(e) });
    }
  });
}

// ── Plantillas ───────────────────────────────────────────────────────────────

export async function cargarPlantillasSugeridas(): Promise<Resultado<{ cargadas: number }>> {
  const session = await requirePermiso("mails", "editor");
  const cargadas = await withUser(session.user.id, async (tx) => {
    let n = 0;
    for (const p of PLANTILLAS_SUGERIDAS) {
      const filas = await tx`
        insert into mail_plantilla (organizacion_id, modulo, clave, nombre, asunto, cuerpo, creada_por, actualizada_por)
        values (mi_organizacion_id(), ${p.modulo}, ${p.clave}, ${p.nombre}, ${p.asunto}, ${p.cuerpo},
                mi_usuario_id(), mi_usuario_id())
        on conflict do nothing
        returning id
      `;
      n += filas.length;
    }
    return n;
  });
  revalidatePath("/mails");
  return { ok: true, cargadas };
}

export async function guardarPlantilla(
  id: string | null,
  data: { nombre: string; modulo: string; asunto: string; cuerpo: string },
): Promise<Resultado<{ id: string }>> {
  const session = await requirePermiso("mails", "editor");
  const nombre = (data.nombre ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const asunto = (data.asunto ?? "").trim().slice(0, 300);
  const cuerpo = (data.cuerpo ?? "").replace(/\r\n/g, "\n").trim().slice(0, 20000);
  if (!nombre) return { error: "Poné un nombre para la plantilla." };
  if (!asunto) return { error: "El asunto no puede quedar vacío." };
  if (!cuerpo) return { error: "El cuerpo no puede quedar vacío." };
  if (!esModulo(data.modulo)) return { error: "Módulo inválido." };
  if (id !== null && !esUuid(id)) return { error: "Plantilla inválida." };
  const invalida = validarFuente(asunto, cuerpo);
  if (invalida) return { error: invalida };

  try {
    const guardada = await withUser(session.user.id, async (tx) => {
      if (id === null) {
        const [f] = await tx<{ id: string }[]>`
          insert into mail_plantilla (organizacion_id, modulo, nombre, asunto, cuerpo, creada_por, actualizada_por)
          values (mi_organizacion_id(), ${data.modulo}, ${nombre}, ${asunto}, ${cuerpo}, mi_usuario_id(), mi_usuario_id())
          returning id
        `;
        return f;
      }
      // La versión sube solo si cambió el texto: el registro de envíos dice
      // con qué versión salió cada mail.
      const [f] = await tx<{ id: string }[]>`
        update mail_plantilla
        set nombre = ${nombre}, modulo = ${data.modulo}, asunto = ${asunto}, cuerpo = ${cuerpo},
            version = version + case when asunto is distinct from ${asunto} or cuerpo is distinct from ${cuerpo} then 1 else 0 end,
            actualizada_por = mi_usuario_id(), actualizada_en = now()
        where id = ${id} and organizacion_id = mi_organizacion_id()
        returning id
      `;
      return f;
    });
    if (!guardada) return { error: "No se encontró la plantilla." };
    revalidatePath("/mails");
    return { ok: true, id: guardada.id };
  } catch (e) {
    if (codigoPg(e) === "23505") return { error: "Ya hay una plantilla con ese nombre." };
    throw e;
  }
}

export async function cambiarPlantillaActiva(id: string, activa: boolean): Promise<Resultado> {
  const session = await requirePermiso("mails", "editor");
  if (!esUuid(id)) return { error: "Plantilla inválida." };
  await withUser(session.user.id, (tx) => tx`
    update mail_plantilla set activa = ${!!activa}, actualizada_por = mi_usuario_id(), actualizada_en = now()
    where id = ${id} and organizacion_id = mi_organizacion_id()
  `);
  revalidatePath("/mails");
  return { ok: true };
}

// ── Alumnos ──────────────────────────────────────────────────────────────────

export async function buscarAlumnos(q: string): Promise<AlumnoMail[]> {
  const session = await requirePermiso("mails");
  const t = (q ?? "").trim().slice(0, 80);
  if (t.length < 2) return [];
  const patron = `%${t.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  return withUser(session.user.id, async (tx) => [
    ...(await tx<AlumnoMail[]>`
      select id, dni, apellido, nombre, legajo, carrera, email
      from estudiante
      where organizacion_id = mi_organizacion_id()
        and (apellido ilike ${patron} or nombre ilike ${patron} or dni like ${patron}
             or legajo ilike ${patron} or email ilike ${patron}
             or (nombre || ' ' || apellido) ilike ${patron})
      order by apellido, nombre
      limit 15
    `),
  ]);
}

// ── Prueba a uno mismo ───────────────────────────────────────────────────────

export async function enviarPrueba(
  fuente: { asunto: string; cuerpo: string; modulo: string },
  estudianteId: string | null,
): Promise<Resultado<{ destinatario: string }>> {
  const session = await requirePermiso("mails", "editor");
  if (!esModulo(fuente.modulo)) return { error: "Módulo inválido." };
  const invalida = validarFuente(fuente.asunto ?? "", fuente.cuerpo ?? "");
  if (invalida) return { error: invalida };
  const destinatario = validarEmail(session.user.email);
  if (!destinatario) return { error: "Tu cuenta no tiene un mail válido." };

  await withUser(session.user.id, async (tx) => {
    let alumno = ALUMNO_EJEMPLO;
    if (estudianteId && esUuid(estudianteId)) {
      const [a] = await tx<AlumnoMail[]>`
        select id, dni, apellido, nombre, legajo, carrera, email from estudiante
        where id = ${estudianteId} and organizacion_id = mi_organizacion_id()
      `;
      if (a) alumno = a;
    }
    // Con un alumno real de Seminario, sus datos reales; si no, los de ejemplo.
    const real =
      fuente.modulo === "seminario" && alumno.id !== ALUMNO_EJEMPLO.id
        ? (await contextosSeminarioPorEstudiante(tx, [alumno.id])).get(alumno.id)
        : undefined;
    const mail = armarMail(
      { asunto: `[PRUEBA] ${fuente.asunto}`, cuerpo: fuente.cuerpo },
      { ...(real ?? CONTEXTO_EJEMPLO_MODULO[fuente.modulo as ModuloMail]), ...contextoAlumno(alumno) },
    );
    await insertarEnvios(tx, [
      {
        tandaId: null,
        plantilla: null,
        modulo: "general",
        motivo: "prueba",
        estudianteId: null,
        destinatario,
        asunto: mail.asunto,
        texto: mail.texto,
        html: mail.html,
        primero: true,
      },
    ]);
  });
  procesarDespues();
  revalidatePath("/mails");
  return { ok: true, destinatario };
}

// ── Tandas ───────────────────────────────────────────────────────────────────

type TxUsuario = Parameters<Parameters<typeof withUser>[1]>[0];

async function alumnosDelFiltro(tx: TxUsuario, f: FiltroDestinatarios): Promise<AlumnoMail[]> {
  const texto = (f.texto ?? "").trim().slice(0, 80);
  const patron = texto ? `%${texto.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
  const carrera = (f.carrera ?? "").trim() || null;
  const programa = esUuid(f.programaId) ? f.programaId : null;
  const anio = Number.isInteger(f.anio) && f.anio! >= 2000 && f.anio! <= 2100 ? f.anio! : null;
  // Lista pegada: DNIs (con o sin puntos) o mails, uno por línea o separados por coma.
  const items = (f.lista ?? "")
    .split(/[\s,;]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, MAX_TANDA);
  const dnis = items.filter((x) => !x.includes("@")).map((x) => x.replace(/\D/g, "")).filter(Boolean);
  const mails = items.filter((x) => x.includes("@"));
  const edicion = esUuid(f.seminarioEdicionId) ? f.seminarioEdicionId : null;
  const comision = edicion && esUuid(f.seminarioComisionId) ? f.seminarioComisionId : null;

  return [
    ...(await tx<AlumnoMail[]>`
      select e.id, e.dni, e.apellido, e.nombre, e.legajo, e.carrera, e.email
      from estudiante e
      where e.organizacion_id = mi_organizacion_id()
        ${patron ? tx`and (e.apellido ilike ${patron} or e.nombre ilike ${patron} or e.dni like ${patron} or e.legajo ilike ${patron})` : tx``}
        ${carrera ? tx`and e.carrera = ${carrera}` : tx``}
        ${
          programa || anio
            ? tx`and exists (
                select 1 from beca_asignacion a
                where a.estudiante_id = e.id
                  ${programa ? tx`and a.programa_id = ${programa}` : tx``}
                  ${anio ? tx`and a.anio = ${anio}` : tx``}
                  ${f.soloActivas ? tx`and a.estado = 'activa'` : tx``}
              )`
            : tx``
        }
        ${
          edicion
            ? tx`and exists (
                select 1 from seminario_inscripcion i
                where i.estudiante_id = e.id and i.edicion_id = ${edicion}
                  and i.anulada_en is null and i.estado <> 'baja'
                  ${comision ? tx`and i.comision_id = ${comision}` : tx``}
              )`
            : tx``
        }
        ${items.length > 0 ? tx`and (e.dni in ${tx(dnis.length ? dnis : [""])} or lower(e.email) in ${tx(mails.length ? mails : [""])})` : tx``}
      order by e.apellido, e.nombre
      limit ${MAX_TANDA + 1}
    `),
  ];
}

// Alumnos del filtro con las variables del módulo de la plantilla. Con una
// edición del seminario elegida se aplica además el filtro por resultado,
// que sale de calcular las condiciones con la regla de la edición.
async function destinatariosConContexto(
  tx: TxUsuario,
  filtro: FiltroDestinatarios,
  modulo: string,
): Promise<{ alumno: AlumnoMail; extra: Contexto }[]> {
  const alumnos = await alumnosDelFiltro(tx, filtro);
  const edicion = esUuid(filtro.seminarioEdicionId) ? filtro.seminarioEdicionId : null;
  if (modulo !== "seminario" && !edicion) return alumnos.map((alumno) => ({ alumno, extra: {} }));

  const contextos = await contextosSeminarioPorEstudiante(
    tx,
    alumnos.slice(0, MAX_TANDA).map((a) => a.id),
    edicion,
  );
  let lista = alumnos.map((alumno) => ({ alumno, extra: contextos.get(alumno.id) ?? {} }));
  if (edicion && filtro.seminarioResultado) {
    const aprobados = filtro.seminarioResultado === "aprobados";
    lista = lista.filter(({ extra }) => extra.todas_aprobadas === aprobados);
  }
  return modulo === "seminario" ? lista : lista.map(({ alumno }) => ({ alumno, extra: {} }));
}

async function plantillaPorId(tx: TxUsuario, id: string): Promise<(PlantillaFila & { nombre: string }) | undefined> {
  const [p] = await tx<(PlantillaFila & { nombre: string })[]>`
    select id, version, modulo, asunto, cuerpo, nombre from mail_plantilla
    where id = ${id} and organizacion_id = mi_organizacion_id() and activa
  `;
  return p;
}

export type VistaDestinatarios = {
  total: number;
  sinEmail: number;
  demasiados: boolean;
  muestra: { nombre: string; email: string | null }[];
  ejemplo: (MailArmado & { para: string }) | null;
};

export async function previsualizarDestinatarios(
  plantillaId: string,
  filtro: FiltroDestinatarios,
): Promise<Resultado<{ vista: VistaDestinatarios }>> {
  const session = await requirePermiso("mails");
  if (!esUuid(plantillaId)) return { error: "Elegí una plantilla." };
  return withUser(session.user.id, async (tx) => {
    const plantilla = await plantillaPorId(tx, plantillaId);
    if (!plantilla) return { error: "La plantilla no existe o está desactivada." };
    const lista = await destinatariosConContexto(tx, filtro, plantilla.modulo);
    const alumnos = lista.map((d) => d.alumno);
    const demasiados = alumnos.length > MAX_TANDA;
    const conEmail = lista.filter((d) => validarEmail(d.alumno.email));
    const primero = conEmail[0];
    return {
      ok: true as const,
      vista: {
        total: Math.min(alumnos.length, MAX_TANDA),
        sinEmail: alumnos.length - conEmail.length,
        demasiados,
        muestra: alumnos.slice(0, 8).map((a) => ({ nombre: `${a.apellido}, ${a.nombre}`, email: a.email })),
        ejemplo: primero
          ? {
              ...armarMail(plantilla, { ...primero.extra, ...contextoAlumno(primero.alumno) }),
              para: validarEmail(primero.alumno.email)!,
            }
          : null,
      },
    };
  });
}

export async function crearTanda(
  plantillaId: string,
  filtro: FiltroDestinatarios,
  descripcion: string,
): Promise<Resultado<{ tandaId: string; encolados: number; sinEmail: number }>> {
  const session = await requirePermiso("mails", "editor");
  if (!esUuid(plantillaId)) return { error: "Elegí una plantilla." };
  const desc = (descripcion ?? "").replace(/\s+/g, " ").trim().slice(0, 200);

  const r = await withUser(session.user.id, async (tx) => {
    const plantilla = await plantillaPorId(tx, plantillaId);
    if (!plantilla) return { error: "La plantilla no existe o está desactivada." };
    const lista = await destinatariosConContexto(tx, filtro, plantilla.modulo);
    const alumnos = lista.map((d) => d.alumno);
    if (alumnos.length > MAX_TANDA) {
      return { error: `Son más de ${MAX_TANDA} alumnos: acotá el filtro.` };
    }
    const conEmail = lista.filter((d) => validarEmail(d.alumno.email));
    if (conEmail.length === 0) return { error: "Ninguno de los alumnos elegidos tiene mail." };

    const [tanda] = await tx<{ id: string }[]>`
      insert into mail_tanda (organizacion_id, plantilla_id, plantilla_version, modulo, descripcion, total, creada_por)
      values (mi_organizacion_id(), ${plantilla.id}, ${plantilla.version}, ${plantilla.modulo},
              ${desc || plantilla.nombre}, ${conEmail.length}, mi_usuario_id())
      returning id
    `;
    const envios: EnvioNuevo[] = conEmail.map(({ alumno: a, extra }) => {
      const mail = armarMail(plantilla, { ...extra, ...contextoAlumno(a) });
      return {
        tandaId: tanda.id,
        plantilla,
        modulo: plantilla.modulo,
        motivo: "tanda",
        estudianteId: a.id,
        destinatario: validarEmail(a.email)!,
        asunto: mail.asunto,
        texto: mail.texto,
        html: mail.html,
      };
    });
    const encolados = await insertarEnvios(tx, envios);
    return { ok: true as const, tandaId: tanda.id, encolados, sinEmail: alumnos.length - conEmail.length };
  });
  if ("ok" in r) {
    procesarDespues();
    revalidatePath("/mails");
  }
  return r;
}

// ── Cola: cancelar, reintentar, procesar ─────────────────────────────────────
// sae_app no puede actualizar mail_envio (la cola es del sistema): estas
// acciones validan el permiso y la organización y escriben como superuser.

export async function cancelarPendientes(tandaId: string): Promise<Resultado<{ cancelados: number }>> {
  const session = await requirePermiso("mails", "editor");
  if (!esUuid(tandaId)) return { error: "Tanda inválida." };
  const filas = await sql`
    update mail_envio set estado = 'cancelado'
    where tanda_id = ${tandaId} and organizacion_id = ${session.user.organizacion_id}
      and estado = 'pendiente'
    returning id
  `;
  revalidatePath("/mails");
  return { ok: true, cancelados: filas.length };
}

export async function reintentarEnvio(envioId: string): Promise<Resultado> {
  const session = await requirePermiso("mails", "editor");
  if (!esUuid(envioId)) return { error: "Envío inválido." };
  const filas = await sql`
    update mail_envio set estado = 'pendiente', intentos = 0, proximo_intento = now(), ultimo_error = null
    where id = ${envioId} and organizacion_id = ${session.user.organizacion_id}
      and estado in ('fallido', 'cancelado')
    returning id
  `;
  if (filas.length === 0) return { error: "Ese mail no está fallido ni cancelado." };
  procesarDespues();
  revalidatePath("/mails");
  return { ok: true };
}

// La página la llama cada ~20 s mientras haya pendientes: así una tanda
// avanza con la pantalla abierta aunque no haya un cron configurado.
export async function procesarAhora(): Promise<{ pendientes: number }> {
  const session = await requireAuth();
  try {
    await procesarCola();
  } catch (e) {
    logger.error("procesarAhora falló", { error: e instanceof Error ? e.message : String(e) });
  }
  const [{ n }] = await sql<[{ n: number }]>`
    select count(*)::int as n from mail_envio
    where organizacion_id = ${session.user.organizacion_id} and estado in ('pendiente', 'enviando')
  `;
  return { pendientes: n };
}

// ── Disparadores ─────────────────────────────────────────────────────────────

export async function guardarDisparador(
  evento: string,
  plantillaId: string | null,
  activo: boolean,
): Promise<Resultado> {
  const session = await requirePermiso("mails", "editor");
  if (!esEventoMail(evento)) return { error: "Evento desconocido." };
  if (plantillaId !== null && !esUuid(plantillaId)) return { error: "Plantilla inválida." };
  await withUser(session.user.id, async (tx) => {
    if (plantillaId === null) {
      await tx`delete from mail_disparador where organizacion_id = mi_organizacion_id() and evento = ${evento}`;
      return;
    }
    await tx`
      insert into mail_disparador (organizacion_id, evento, plantilla_id, activo, actualizado_por)
      values (mi_organizacion_id(), ${evento}, ${plantillaId}, ${!!activo}, mi_usuario_id())
      on conflict (organizacion_id, evento) do update
        set plantilla_id = excluded.plantilla_id, activo = excluded.activo,
            actualizado_por = excluded.actualizado_por, actualizado_en = now()
    `;
  });
  revalidatePath("/mails");
  return { ok: true };
}

// ── Lectura para fichas y detalle ────────────────────────────────────────────

export async function obtenerEnvio(id: string): Promise<EnvioDetalle | null> {
  const session = await requirePermiso("mails");
  if (!esUuid(id)) return null;
  const [e] = await withUser(session.user.id, (tx) => tx<EnvioDetalle[]>`
    select e.id, e.destinatario, e.asunto, e.cuerpo_html, e.estado, e.motivo, e.intentos,
           e.ultimo_error, e.proveedor, e.mensaje_id, e.creado_en::text, e.enviado_en::text,
           p.nombre as plantilla, e.plantilla_version, u.nombre as disparado_por
    from mail_envio e
    left join mail_plantilla p on p.id = e.plantilla_id
    left join usuario u on u.id = e.disparado_por
    where e.id = ${id}
  `);
  return e ?? null;
}

// Mails que recibió un alumno (para su ficha). RLS deja ver los del módulo
// que la persona tenga permitido.
export async function obtenerMailsDeEstudiante(estudianteId: string): Promise<EnvioFila[]> {
  const session = await requireAuth();
  if (!esUuid(estudianteId)) return [];
  return withUser(session.user.id, async (tx) => [
    ...(await tx<EnvioFila[]>`
      select e.id, e.destinatario, e.asunto, e.estado, e.motivo, e.modulo, e.creado_en::text,
             e.enviado_en::text, e.tanda_id, p.nombre as plantilla, null::text as alumno
      from mail_envio e
      left join mail_plantilla p on p.id = e.plantilla_id
      where e.estudiante_id = ${estudianteId}
      order by e.creado_en desc
      limit 100
    `),
  ]);
}
