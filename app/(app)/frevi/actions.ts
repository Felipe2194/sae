"use server";

// Acciones de Frevi para el equipo de la SAE: marcar respuestas desde el chat
// y trabajar la bandeja de revisión (/frevi/revision). Cada acción vuelve a
// mirar la sesión y el rol (lib/frevi/roles.ts): una Server Action es un
// endpoint aparte y no alcanza con esconder el botón.

import { revalidatePath } from "next/cache";
import { ErrorAccesoFrevi, sesionFrevi, type SesionFrevi } from "@/lib/frevi/integracion";
import { conOrganizacion } from "@/lib/frevi/db-frevi";
import { puede, type AccionFrevi } from "@/lib/frevi/roles";
import { publicar } from "@/lib/frevi/repo";
import { levantarBloqueos } from "@/lib/frevi/uso";
import { enmascararDatosPersonales } from "@/lib/frevi/privacidad";
import { ordenarCorreccion } from "@/lib/frevi/ordenar";
import { adivinarTema, TEMAS, type Tema } from "@/lib/frevi/marcas";
import {
  agregarPrueba,
  aprobarFaq,
  cambiarEstadoMarca,
  guardarMarca,
  marcaConPregunta,
  proponerFaq,
  resolverMarcasPublicadas,
  validarMarca,
} from "@/lib/frevi/revision";

type Resultado<T = object> = ({ ok: true } & T) | { error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// Lo que escribe el equipo (correcciones, preguntas frecuentes, notas) se guarda
// con DNI, legajos, claves y cuentas tapados, pero con mails y teléfonos de las
// áreas, que son justamente lo que una respuesta suele tener que dar.
function texto(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, max);
  return t ? enmascararDatosPersonales(t, { contactos: false }) : null;
}

/** Sesión con el permiso pedido, o el error para mostrar. */
async function conPermiso(accion: AccionFrevi): Promise<SesionFrevi | { error: string }> {
  try {
    const s = await sesionFrevi();
    if (!puede(s.rol, accion)) return { error: "Tu rol en Frevi no permite hacer esto." };
    return s;
  } catch (e) {
    if (e instanceof ErrorAccesoFrevi) return { error: e.message };
    throw e;
  }
}

// ── Desde el chat ────────────────────────────────────────────────────────────

/** Marca una respuesta: Bien, o Mal con motivo, respuesta correcta y fuente (opcionales). */
export async function marcarRespuesta(entrada: Record<string, unknown>): Promise<Resultado> {
  const s = await conPermiso("marcar");
  if ("error" in s) return s;
  const v = validarMarca(entrada);
  if ("error" in v) return v;
  const ok = await conOrganizacion(s.organizacionId, (db) => guardarMarca(db, s.usuarioId, v.marca));
  if (!ok) return { error: "No encontré esa respuesta. Puede que todavía se esté guardando: probá en unos segundos." };
  revalidatePath("/frevi/revision");
  return { ok: true };
}

/**
 * Corrección en un paso, para quien puede aprobar y publicar: marca la
 * respuesta, crea la pregunta frecuente con la respuesta correcta (ya ordenada
 * y revisada por la persona), la aprueba y publica una versión nueva. Todo en
 * una transacción: si algo falla, no queda nada a medias.
 */
export async function corregirYPublicar(
  entrada: Record<string, unknown>,
): Promise<Resultado<{ numero: number }>> {
  const s = await conPermiso("publicar");
  if ("error" in s) return s;
  const v = validarMarca({ ...entrada, resultado: "incorrecta", respuestaCorrecta: entrada.respuesta });
  if ("error" in v) return v;
  const { marca } = v;
  if (!marca.respuestaCorrecta) return { error: "Escribí la respuesta correcta." };
  const temaPedido = entrada.tema;
  try {
    const numero = await conOrganizacion(s.organizacionId, async (db) => {
      if (!(await guardarMarca(db, s.usuarioId, marca))) throw new ErrorCorreccion("No encontré esa respuesta. Probá en unos segundos.");
      const m = await marcaConPregunta(db, marca.mensajeId, s.usuarioId);
      const pregunta = m?.pregunta?.trim().slice(0, 300);
      if (!m || !pregunta) throw new ErrorCorreccion("No encontré la pregunta de esta respuesta.");
      const tema: Tema = TEMAS.includes(temaPedido as Tema) ? (temaPedido as Tema) : adivinarTema(pregunta);
      const faqId = await proponerFaq(db, m.feedbackId, {
        tema,
        pregunta,
        respuesta: marca.respuestaCorrecta!,
        fuente: marca.fuente,
      });
      await aprobarFaq(db, faqId, s.usuarioId);
      const n = await publicar(db, s.usuarioId, `Corrección desde el chat: ${pregunta.slice(0, 120)}`);
      await resolverMarcasPublicadas(db, n, s.usuarioId);
      return n;
    });
    revalidatePath("/frevi");
    revalidatePath("/frevi/revision");
    return { ok: true, numero };
  } catch (e) {
    if (e instanceof ErrorCorreccion) return { error: e.message };
    if (e instanceof Error && e.message.startsWith("No hay instrucciones aprobadas")) return { error: e.message };
    throw e;
  }
}

class ErrorCorreccion extends Error {}

// ── Bandeja de revisión ──────────────────────────────────────────────────────

/**
 * Ordena la corrección escrita a mano con el formato de Frevi, sin agregar ni
 * sacar datos. No guarda nada: devuelve el texto para que la persona lo revise.
 */
export async function ordenarRespuesta(entrada: Record<string, unknown>): Promise<Resultado<{ respuesta: string }>> {
  const s = await conPermiso("revisar");
  if ("error" in s) return s;
  const pregunta = texto(entrada.pregunta, 300);
  const borrador = texto(entrada.respuesta, 3000);
  if (!pregunta || !borrador) return { error: "Falta la pregunta o la respuesta para ordenar." };
  try {
    const r = await ordenarCorreccion({ pregunta, borrador });
    if (r.ok) return { ok: true, respuesta: r.respuesta };
    if (r.motivo === "datos_nuevos") {
      return { error: `No la ordené: la versión ordenada agregaba datos que no escribiste (${r.datos?.join(", ")}). Quedó tu texto.` };
    }
    if (r.motivo === "datos_perdidos") {
      return { error: `No la ordené: la versión ordenada perdía datos (${r.datos?.join(", ")}). Quedó tu texto.` };
    }
    return { error: "No pude ordenarla. Quedó tu texto; podés proponerla igual." };
  } catch (e) {
    console.error("[frevi] error al ordenar una corrección", e);
    return { error: "No pude ordenarla por un error. Quedó tu texto; podés proponerla igual." };
  }
}

export async function proponerPreguntaFrecuente(entrada: Record<string, unknown>): Promise<Resultado> {
  const s = await conPermiso("revisar");
  if ("error" in s) return s;
  const tema = texto(entrada.tema, 60);
  const pregunta = texto(entrada.pregunta, 300);
  const respuesta = texto(entrada.respuesta, 3000);
  if (!esUuid(entrada.feedbackId) || !tema || !pregunta || !respuesta) {
    return { error: "Completá tema, pregunta y respuesta." };
  }
  const feedbackId = entrada.feedbackId;
  await conOrganizacion(s.organizacionId, (db) =>
    proponerFaq(db, feedbackId, { tema, pregunta, respuesta, fuente: texto(entrada.fuente, 500) }),
  );
  revalidatePath("/frevi/revision");
  return { ok: true };
}

export async function sumarAPruebas(entrada: Record<string, unknown>): Promise<Resultado> {
  const s = await conPermiso("revisar");
  if ("error" in s) return s;
  const tema = texto(entrada.tema, 60);
  const pregunta = texto(entrada.pregunta, 300);
  const debeDecir = texto(entrada.debeDecir, 1000);
  if (!esUuid(entrada.feedbackId) || !tema || !pregunta || !debeDecir) {
    return { error: "Completá tema, pregunta y qué tiene que decir la respuesta." };
  }
  const feedbackId = entrada.feedbackId;
  await conOrganizacion(s.organizacionId, (db) =>
    agregarPrueba(db, feedbackId, { tema, pregunta, debeDecir, noDebe: texto(entrada.noDebe, 1000) ?? "" }),
  );
  revalidatePath("/frevi/revision");
  return { ok: true };
}

export async function cerrarMarca(feedbackId: unknown, estado: unknown): Promise<Resultado> {
  const s = await conPermiso("revisar");
  if ("error" in s) return s;
  if (!esUuid(feedbackId) || (estado !== "descartada" && estado !== "resuelta" && estado !== "pendiente")) {
    return { error: "Pedido inválido." };
  }
  await conOrganizacion(s.organizacionId, (db) => cambiarEstadoMarca(db, feedbackId, estado, s.usuarioId));
  revalidatePath("/frevi/revision");
  return { ok: true };
}

export async function aprobarPreguntaFrecuente(faqId: unknown): Promise<Resultado> {
  const s = await conPermiso("aprobar");
  if ("error" in s) return s;
  if (!esUuid(faqId)) return { error: "Pedido inválido." };
  await conOrganizacion(s.organizacionId, (db) => aprobarFaq(db, faqId, s.usuarioId));
  revalidatePath("/frevi/revision");
  return { ok: true };
}

/**
 * Publica una versión nueva con todo lo aprobado. Antes de usarla conviene
 * correr las pruebas (npx tsx scripts/frevi-pruebas.ts) en modo borrador.
 */
export async function publicarVersion(nota: unknown): Promise<Resultado<{ numero: number }>> {
  const s = await conPermiso("publicar");
  if ("error" in s) return s;
  try {
    const numero = await conOrganizacion(s.organizacionId, async (db) => {
      const n = await publicar(db, s.usuarioId, texto(nota, 300));
      await resolverMarcasPublicadas(db, n, s.usuarioId);
      return n;
    });
    revalidatePath("/frevi");
    revalidatePath("/frevi/revision");
    return { ok: true, numero };
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("No hay instrucciones aprobadas")) return { error: e.message };
    throw e;
  }
}

export async function levantarBloqueo(clave: unknown): Promise<Resultado> {
  const s = await conPermiso("desbloquear");
  if ("error" in s) return s;
  if (typeof clave !== "string" || !/^usuario:[0-9a-f-]{36}$/i.test(clave)) return { error: "Pedido inválido." };
  await conOrganizacion(s.organizacionId, (db) => levantarBloqueos(db, clave, s.usuarioId));
  revalidatePath("/frevi/revision");
  return { ok: true };
}
