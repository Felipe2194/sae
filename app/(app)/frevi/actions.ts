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
import { aplicarEdiciones, pedirPropuesta, validarNuevaFaq, type Edicion, type NuevaFaq } from "@/lib/frevi/cambios";
import { cargarBaseEditable, guardarCambios } from "@/lib/frevi/cambios-base";
import { cerrarSenales } from "@/lib/frevi/senales-db";
import { cambiarEstadoGuardada } from "@/lib/frevi/guardadas";
import { aprobarVariantes, descartarVariantes, proponerVariantes } from "@/lib/frevi/ranking-db";
import { limpiarVariante } from "@/lib/frevi/ranking";
import { cambiarPrueba, datosParaPublicar, guardarResultadoPruebas } from "@/lib/frevi/corridas";
import { decidirPublicacion } from "@/lib/frevi/regresiones";
import {
  agregarPrueba,
  aprobarFaq,
  faqBorrador,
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

// ── Actualizar un dato ───────────────────────────────────────────────────────

/** Lo que ve la persona antes de publicar: el antes y el después de cada parte que cambia. */
export interface VistaCambio {
  resumen: string;
  falta: string | null;
  ediciones: (Edicion & { titulo: string; sinAprobar: boolean })[];
  nuevaFaq: NuevaFaq | null;
}

/**
 * Paso 1: a partir del pedido escrito como sale ("hay que cambiar los horarios
 * de fútbol masculino..."), Frevi busca el dato en la base y propone el cambio.
 * No guarda nada.
 */
export async function prepararCambio(pedidoCrudo: unknown): Promise<Resultado<{ vista: VistaCambio }>> {
  const s = await conPermiso("publicar");
  if ("error" in s) return s;
  const pedido = texto(pedidoCrudo, 2000);
  if (!pedido) return { error: "Escribí qué dato hay que cambiar." };
  try {
    const base = await conOrganizacion(s.organizacionId, (db) => cargarBaseEditable(db));
    const p = await pedirPropuesta(base, pedido);
    if (p.falta) return { ok: true, vista: { resumen: p.resumen, falta: p.falta, ediciones: [], nuevaFaq: null } };
    const r = aplicarEdiciones(base, pedido, p.ediciones);
    if (!r.ok) return { error: r.error };
    const errorFaq = validarNuevaFaq(pedido, p.nuevaFaq);
    if (errorFaq) return { error: errorFaq };
    if (!r.aplicadas.length && !p.nuevaFaq) return { error: "No encontré nada que cambiar con ese pedido." };
    return {
      ok: true,
      vista: {
        resumen: p.resumen,
        falta: null,
        ediciones: r.aplicadas.map((a) => ({ tipo: a.tipo, donde: a.donde, buscar: a.buscar, reemplazar: a.reemplazar, titulo: a.titulo, sinAprobar: a.sinAprobar })),
        nuevaFaq: p.nuevaFaq,
      },
    };
  } catch (e) {
    console.error("[frevi] error al preparar un cambio", e);
    return { error: "No pude preparar el cambio por un error. Probá de nuevo." };
  }
}

/**
 * Paso 2: publica lo que la persona vio. Vuelve a aplicar las ediciones contra
 * la base de este momento (si alguien la cambió en el medio y el texto ya no
 * está, no se publica nada) y guarda todo en una transacción.
 */
export async function publicarCambio(entrada: Record<string, unknown>): Promise<Resultado<{ numero: number }>> {
  const s = await conPermiso("publicar");
  if ("error" in s) return s;
  const pedido = texto(entrada.pedido, 2000);
  if (!pedido || !Array.isArray(entrada.ediciones)) return { error: "Pedido inválido." };
  const ediciones: Edicion[] = [];
  for (const e of entrada.ediciones as Record<string, unknown>[]) {
    if (
      (e?.tipo !== "documento" && e?.tipo !== "faq") ||
      typeof e.donde !== "string" ||
      typeof e.buscar !== "string" ||
      typeof e.reemplazar !== "string"
    ) {
      return { error: "Pedido inválido." };
    }
    ediciones.push({ tipo: e.tipo, donde: e.donde, buscar: e.buscar, reemplazar: e.reemplazar.slice(0, 5000) });
  }
  const f = entrada.nuevaFaq as Record<string, unknown> | null | undefined;
  const nuevaFaq: NuevaFaq | null = f
    ? { tema: f.tema as Tema, pregunta: texto(f.pregunta, 300) ?? "", respuesta: texto(f.respuesta, 3000) ?? "" }
    : null;
  try {
    const numero = await conOrganizacion(s.organizacionId, async (db) => {
      const base = await cargarBaseEditable(db);
      const r = aplicarEdiciones(base, pedido, ediciones);
      if (!r.ok) throw new ErrorCorreccion(`${r.error} Puede que la base haya cambiado: prepará el cambio de nuevo.`);
      const errorFaq = validarNuevaFaq(pedido, nuevaFaq);
      if (errorFaq) throw new ErrorCorreccion(errorFaq);
      await guardarCambios(db, s.usuarioId, pedido, r.aplicadas, nuevaFaq, base);
      return publicar(db, s.usuarioId, `Dato actualizado: ${pedido.slice(0, 120)}`);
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

// ── Señales automáticas ──────────────────────────────────────────────────────

const esClave = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 300;

/**
 * Crea una pregunta frecuente en borrador a partir de un grupo de señales (la
 * pregunta que Frevi no supo contestar o que tuvieron que reformular) y deja
 * las señales de esa clave como vistas, enlazadas a la ficha.
 */
export async function crearFichaDesdeSenales(entrada: Record<string, unknown>): Promise<Resultado> {
  const s = await conPermiso("revisar");
  if ("error" in s) return s;
  const tema = texto(entrada.tema, 60);
  const pregunta = texto(entrada.pregunta, 300);
  const respuesta = texto(entrada.respuesta, 3000);
  if (!esClave(entrada.clave) || !tema || !pregunta || !respuesta) {
    return { error: "Completá tema, pregunta y respuesta." };
  }
  const clave = entrada.clave;
  await conOrganizacion(s.organizacionId, async (db) => {
    const faqId = await faqBorrador(db, { tema, pregunta, respuesta, fuente: texto(entrada.fuente, 500) });
    await cerrarSenales(db, clave, "vista", s.usuarioId, faqId);
  });
  revalidatePath("/frevi/revision");
  return { ok: true };
}

/** Descarta las señales abiertas de una pregunta (por ejemplo, una consulta que no es de la facultad). */
export async function descartarSenales(clave: unknown): Promise<Resultado> {
  const s = await conPermiso("revisar");
  if ("error" in s) return s;
  if (!esClave(clave)) return { error: "Pedido inválido." };
  await conOrganizacion(s.organizacionId, (db) => cerrarSenales(db, clave, "descartada", s.usuarioId));
  revalidatePath("/frevi/revision");
  return { ok: true };
}

// ── Ranking semanal y variantes ──────────────────────────────────────────────

/** Lista de formas de preguntar que manda el navegador, limpias y con datos personales tapados. */
function variantesDe(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .slice(0, 20)
    .map((x) => texto(x, 200))
    .filter((x): x is string => Boolean(x))
    .map(limpiarVariante)
    .filter(Boolean);
}

/** Suma formas en que preguntaron los estudiantes como variantes propuestas de una ficha existente. */
export async function sumarVariantes(entrada: Record<string, unknown>): Promise<Resultado<{ nuevas: number }>> {
  const s = await conPermiso("revisar");
  if ("error" in s) return s;
  const variantes = variantesDe(entrada.variantes);
  if (!esUuid(entrada.faqId) || !variantes.length) return { error: "Pedido inválido." };
  const faqId = entrada.faqId;
  const nuevas = await conOrganizacion(s.organizacionId, (db) => proponerVariantes(db, faqId, variantes));
  if (nuevas < 0) return { error: "No encontré esa ficha." };
  revalidatePath("/frevi/revision");
  return { ok: true, nuevas };
}

/** Crea una ficha en borrador desde un grupo del ranking, con las otras formas como variantes. */
export async function crearFichaDesdeRanking(entrada: Record<string, unknown>): Promise<Resultado> {
  const s = await conPermiso("revisar");
  if ("error" in s) return s;
  const tema = texto(entrada.tema, 60);
  const pregunta = texto(entrada.pregunta, 300);
  const respuesta = texto(entrada.respuesta, 3000);
  if (!tema || !pregunta || !respuesta) return { error: "Completá tema, pregunta y respuesta." };
  const variantes = variantesDe(entrada.variantes);
  await conOrganizacion(s.organizacionId, (db) =>
    faqBorrador(db, { tema, pregunta, respuesta, fuente: texto(entrada.fuente, 500), variantes }),
  );
  revalidatePath("/frevi/revision");
  return { ok: true };
}

export async function aprobarVariantesFaq(faqId: unknown): Promise<Resultado> {
  const s = await conPermiso("aprobar");
  if ("error" in s) return s;
  if (!esUuid(faqId)) return { error: "Pedido inválido." };
  await conOrganizacion(s.organizacionId, (db) => aprobarVariantes(db, faqId, s.usuarioId));
  revalidatePath("/frevi/revision");
  return { ok: true };
}

export async function descartarVariantesFaq(faqId: unknown): Promise<Resultado> {
  const s = await conPermiso("aprobar");
  if ("error" in s) return s;
  if (!esUuid(faqId)) return { error: "Pedido inválido." };
  await conOrganizacion(s.organizacionId, (db) => descartarVariantes(db, faqId));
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
export async function publicarVersion(
  nota: unknown,
  forzar: unknown = false,
): Promise<Resultado<{ numero: number }> | { error: string; puedeForzar: boolean }> {
  const s = await conPermiso("publicar");
  if ("error" in s) return s;
  const notaLimpia = texto(nota, 300);
  try {
    const r = await conOrganizacion(s.organizacionId, async (db) => {
      // Antes de publicar: las pruebas tienen que estar corridas sobre esto mismo y
      // ninguna que pasaba puede fallar ahora, salvo que se publique igual con nota.
      const decision = decidirPublicacion({ ...(await datosParaPublicar(db)), forzar: forzar === true, nota: notaLimpia });
      if ("error" in decision) return decision;
      const n = await publicar(db, s.usuarioId, notaLimpia);
      await guardarResultadoPruebas(db, n, decision.resultado);
      await resolverMarcasPublicadas(db, n, s.usuarioId);
      return { numero: n };
    });
    if ("error" in r) return r;
    revalidatePath("/frevi");
    revalidatePath("/frevi/revision");
    return { ok: true, numero: r.numero };
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("No hay instrucciones aprobadas")) return { error: e.message };
    throw e;
  }
}

/** Desactiva una prueba que quedó vieja, o la vuelve a activar. */
export async function cambiarPruebaActiva(pruebaId: unknown, activa: unknown): Promise<Resultado> {
  const s = await conPermiso("revisar");
  if ("error" in s) return s;
  if (!esUuid(pruebaId) || typeof activa !== "boolean") return { error: "Pedido inválido." };
  const ok = await conOrganizacion(s.organizacionId, (db) => cambiarPrueba(db, pruebaId, activa));
  if (!ok) return { error: "No encontré esa prueba." };
  revalidatePath("/frevi/revision");
  return { ok: true };
}

export async function levantarBloqueo(clave: unknown): Promise<Resultado> {
  const s = await conPermiso("desbloquear");
  if ("error" in s) return s;
  // Usuarios del chat de prueba, o la huella cifrada de un alumno del chat público.
  if (typeof clave !== "string" || !/^(usuario:[0-9a-f-]{36}|huella:[0-9a-f]{64})$/i.test(clave)) {
    return { error: "Pedido inválido." };
  }
  await conOrganizacion(s.organizacionId, (db) => levantarBloqueos(db, clave, s.usuarioId));
  revalidatePath("/frevi/revision");
  return { ok: true };
}

/**
 * Aprueba (estado activa) o descarta una respuesta guardada. Aprobar pide
 * permiso de aprobar; descartar alcanza con revisar, porque solo hace que la
 * próxima vez responda el modelo.
 */
export async function cambiarGuardada(id: unknown, estado: unknown): Promise<Resultado> {
  if (estado !== "activa" && estado !== "descartada") return { error: "Pedido inválido." };
  const s = await conPermiso(estado === "activa" ? "aprobar" : "revisar");
  if ("error" in s) return s;
  if (!esUuid(id)) return { error: "Pedido inválido." };
  const ok = await conOrganizacion(s.organizacionId, (db) => cambiarEstadoGuardada(db, id, estado, s.usuarioId));
  if (!ok) return { error: "Esa respuesta ya no está guardada." };
  revalidatePath("/frevi/revision");
  return { ok: true };
}
