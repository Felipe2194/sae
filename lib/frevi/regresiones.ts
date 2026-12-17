// Pruebas antes de publicar (etapa 3 del plan de crecimiento). Lógica pura:
// qué pruebas dejaron de pasar y si se puede publicar con lo que se probó.

import { createHash } from "node:crypto";
import type { Veredicto } from "./pruebas";

/** Minutos después de los cuales una corrida que sigue "corriendo" se da por cortada. */
export const CORRIDA_VENCIDA_MIN = 15;

export interface ResultadoPrueba {
  pruebaId: string;
  codigo: string;
  veredicto: Veredicto;
}

/** Huella de lo que se prueba y se publica: si cambia algo aprobado, cambia la huella. */
export function huellaContenido(instrucciones: string, baseMd: string): string {
  return createHash("sha256").update(instrucciones).update("\u0000").update(baseMd).digest("hex");
}

export function contarVeredictos(rs: { veredicto: Veredicto }[]) {
  return {
    total: rs.length,
    pasan: rs.filter((r) => r.veredicto === "pasa").length,
    fallan: rs.filter((r) => r.veredicto === "falla").length,
    revisar: rs.filter((r) => r.veredicto === "revisar").length,
  };
}

/** Códigos de las pruebas que pasaban en la referencia y ahora fallan, ordenados. */
export function regresiones(actual: ResultadoPrueba[], referencia: ResultadoPrueba[]): string[] {
  const antes = new Map(referencia.map((r) => [r.pruebaId, r.veredicto]));
  return actual
    .filter((r) => r.veredicto === "falla" && antes.get(r.pruebaId) === "pasa")
    .map((r) => r.codigo)
    .sort();
}

export interface CorridaParaPublicar {
  id: string;
  estado: "corriendo" | "terminada" | "error" | "cortada";
  baseHash: string | null;
}

export interface DatosPublicacion {
  /** Pruebas activas en este momento. */
  pruebasActivas: number;
  /** Huella de lo aprobado que se va a publicar. */
  huella: string;
  /** La última corrida terminada sobre esa misma huella, si hay. */
  corrida: CorridaParaPublicar | null;
  /** Resultados de esa corrida y de la de referencia (la de la publicación anterior). */
  actual: ResultadoPrueba[];
  referencia: ResultadoPrueba[];
  /** La persona pidió publicar igual y dejó una nota. */
  forzar: boolean;
  nota: string | null;
}

export type DecisionPublicacion =
  | { ok: true; resultado: Record<string, unknown> }
  | { error: string; puedeForzar: boolean };

/**
 * Decide si se puede publicar desde la bandeja. Se frena si no hay una corrida
 * terminada sobre lo que se va a publicar, o si alguna prueba que pasaba
 * ahora falla. En los dos casos se puede publicar igual con una nota, que
 * queda guardada en la publicación.
 */
export function decidirPublicacion(d: DatosPublicacion): DecisionPublicacion {
  if (d.forzar && !d.nota) {
    return { error: "Escribí en la nota por qué se publica igual.", puedeForzar: true };
  }
  if (d.pruebasActivas === 0) return { ok: true, resultado: { sin_pruebas: true } };

  const alDia = d.corrida && d.corrida.estado === "terminada" && d.corrida.baseHash === d.huella ? d.corrida : null;
  if (!alDia) {
    if (d.forzar) return { ok: true, resultado: { sin_corrida: true, publicado_igual: true, nota: d.nota } };
    return {
      error:
        "Corré las pruebas sobre lo aprobado antes de publicar (pestaña Pruebas). Si hace falta publicar ya, escribí una nota y publicá igual.",
      puedeForzar: true,
    };
  }

  const caidas = regresiones(d.actual, d.referencia);
  const base = { corrida_id: alDia.id, ...contarVeredictos(d.actual), regresiones: caidas };
  if (caidas.length && !d.forzar) {
    return {
      error: `Dejan de pasar: ${caidas.join(", ")}. Revisalas en la pestaña Pruebas o escribí una nota y publicá igual.`,
      puedeForzar: true,
    };
  }
  return { ok: true, resultado: caidas.length ? { ...base, publicado_igual: true, nota: d.nota } : base };
}

/** Corre `tareas` de a `concurrencia` a la vez, en el orden en que vienen. */
export async function enParalelo<T>(items: T[], concurrencia: number, tarea: (item: T) => Promise<void>) {
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < items.length) {
      const item = items[siguiente++];
      await tarea(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrencia, items.length) }, trabajador));
}
