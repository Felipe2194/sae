// Ranking semanal (etapa 2 del plan de crecimiento de Frevi): las preguntas más
// hechas de la semana, agrupadas aunque estén escritas distinto, con cuántas
// quedaron sin dato o marcadas Mal y si ya tienen ficha. Cuando tienen ficha,
// las formas en que preguntaron los estudiantes se pueden sumar como variantes.
//
// Este archivo es puro (se prueba sin base). La consulta está en ranking-db.ts.

import { claveComparacion } from "./normalizar";
import { parecido } from "./senales";

/** Una clave de pregunta con sus números de la semana (sale de la base ya sumada). */
export interface FilaClave {
  clave: string;
  /** La última forma en que la escribió un estudiante (enmascarada). */
  pregunta: string;
  veces: number;
  sinDato: number;
  mal: number;
  porFaq: number;
}

export interface FichaExistente {
  id: string;
  tema: string;
  pregunta: string;
  estado: string;
  variantes: string[];
  variantesPropuestas: string[];
}

export interface GrupoRanking {
  clave: string;
  pregunta: string;
  veces: number;
  sinDato: number;
  mal: number;
  porFaq: number;
  /** Formas distintas en que se preguntó, la más repetida primero. */
  formas: { pregunta: string; veces: number }[];
  ficha: { id: string; pregunta: string; estado: string } | null;
  /** Formas que todavía no están en la ficha (ni como pregunta, ni como variante, ni propuestas). */
  formasNuevas: string[];
}

/** Para agrupar se pide más parecido que para detectar una reformulación: un grupo mezclado confunde el ranking. */
export const UMBRAL_GRUPO = 0.75;

/** Agrupa las claves parecidas. Cada grupo toma como cara la clave más repetida. */
export function agruparPreguntas(filas: FilaClave[]): Omit<GrupoRanking, "ficha" | "formasNuevas">[] {
  const ordenadas = [...filas].sort((a, b) => b.veces - a.veces || a.clave.localeCompare(b.clave));
  const grupos: Omit<GrupoRanking, "ficha" | "formasNuevas">[] = [];
  for (const f of ordenadas) {
    const g = grupos.find((x) => parecido(x.clave, f.clave) >= UMBRAL_GRUPO);
    if (g) {
      g.veces += f.veces;
      g.sinDato += f.sinDato;
      g.mal += f.mal;
      g.porFaq += f.porFaq;
      g.formas.push({ pregunta: f.pregunta, veces: f.veces });
    } else {
      grupos.push({
        clave: f.clave,
        pregunta: f.pregunta,
        veces: f.veces,
        sinDato: f.sinDato,
        mal: f.mal,
        porFaq: f.porFaq,
        formas: [{ pregunta: f.pregunta, veces: f.veces }],
      });
    }
  }
  return grupos.sort((a, b) => b.veces - a.veces);
}

function clavesDeFicha(f: FichaExistente): Set<string> {
  return new Set([f.pregunta, ...f.variantes, ...f.variantesPropuestas].map(claveComparacion));
}

/** La ficha que contesta este grupo: primero por coincidencia exacta, después por parecido. */
export function fichaDelGrupo(
  grupo: Pick<GrupoRanking, "clave" | "formas">,
  fichas: FichaExistente[],
): FichaExistente | null {
  const claves = new Set([grupo.clave, ...grupo.formas.map((f) => claveComparacion(f.pregunta))]);
  const exacta = fichas.find((f) => [...clavesDeFicha(f)].some((c) => claves.has(c)));
  if (exacta) return exacta;
  let mejor: FichaExistente | null = null;
  let puntaje = 0;
  for (const f of fichas) {
    const p = Math.max(...[f.pregunta, ...f.variantes].map((q) => parecido(grupo.clave, q)));
    if (p >= UMBRAL_GRUPO && p > puntaje) {
      mejor = f;
      puntaje = p;
    }
  }
  return mejor;
}

/** Arma el ranking: agrupa, busca la ficha de cada grupo y qué formas faltan en ella. */
export function armarRanking(filas: FilaClave[], fichas: FichaExistente[], limite = 15): GrupoRanking[] {
  return agruparPreguntas(filas)
    .slice(0, limite)
    .map((g) => {
      const ficha = fichaDelGrupo(g, fichas);
      const yaEsta = ficha ? clavesDeFicha(ficha) : new Set<string>();
      const vistas = new Set<string>();
      const formasNuevas: string[] = [];
      if (ficha) {
        for (const f of g.formas) {
          const c = claveComparacion(f.pregunta);
          if (!c || yaEsta.has(c) || vistas.has(c)) continue;
          vistas.add(c);
          formasNuevas.push(f.pregunta);
        }
      }
      return {
        ...g,
        formas: g.formas.slice(0, 8),
        ficha: ficha ? { id: ficha.id, pregunta: ficha.pregunta, estado: ficha.estado } : null,
        formasNuevas: formasNuevas.slice(0, 8),
      };
    });
}

/**
 * Limpia una variante antes de guardarla: una línea, sin comas (en la base de
 * Frevi las variantes van separadas por comas) y sin signos que sobran. La
 * comparación usa la clave (sin tildes ni signos), así que no se pierde nada.
 */
export function limpiarVariante(texto: string): string {
  return texto
    .replace(/[\r\n,;]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}
