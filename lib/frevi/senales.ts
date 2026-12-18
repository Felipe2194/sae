// Señales automáticas (etapa 1 del plan de crecimiento de Frevi): pistas que deja
// cada consulta sin que nadie tenga que marcar nada. Este archivo es puro (sin
// base de datos) para poder probarlo; lo que guarda está en senales-db.ts.
//
// - sin_dato: Frevi dijo que no tenía el dato. Las reglas fijas le piden que
//   termine esas respuestas con MARCA_SIN_DATO, que se borra antes de que la vea
//   nadie. Si el modelo se olvida de la marca, una lista corta de frases hace de
//   respaldo.
// - reformulada: el estudiante vuelve a preguntar lo mismo con otras palabras a
//   los pocos minutos. Casi seguro la respuesta anterior no le sirvió.

import { claveComparacion, sinTildes } from "./normalizar";
import type { MotivoFiltro } from "./guardia";

export type TipoSenal = "sin_dato" | "reformulada" | "alumno";

/** Marca oculta que el modelo agrega al final cuando la base no tiene el dato. */
export const MARCA_SIN_DATO = "[[SIN_DATO]]";

/** Minutos dentro de los que una pregunta parecida cuenta como reformulación. */
export const VENTANA_REFORMULACION_MIN = 5;

const MARCA_RE = /\[\[\s*sin[_ ]dato\s*\]\]/gi;

/** Saca la marca del texto (puede venir con espacios o minúsculas). */
export function quitarMarcaSinDato(texto: string): { texto: string; marcada: boolean } {
  const marcada = MARCA_RE.test(texto);
  MARCA_RE.lastIndex = 0;
  if (!marcada) return { texto, marcada: false };
  return { texto: texto.replace(MARCA_RE, "").replace(/[ \t]+\n/g, "\n").trimEnd(), marcada: true };
}

// Frases de respaldo. Son pocas y bien concretas a propósito: una señal de más
// solo agrega una línea a la bandeja, pero una lista larga confunde "no tengo
// el horario de ese día" con "no hace falta que lo tengas".
const FRASES_SIN_DATO = [
  "no tengo ese dato",
  "no tengo esa informacion",
  "no tengo informacion sobre",
  "no tengo informacion de",
  "no tengo el dato",
  "no cuento con esa informacion",
  "no cuento con ese dato",
  "no figura en la base",
  "no esta en la base",
  "no encontre ese dato",
  "no encontre informacion",
];

/** Saca la marca sin tocar nada más: sirve mientras el texto llega de a pedazos. */
export function sinMarca(texto: string): string {
  return texto.replace(MARCA_RE, "");
}

/** Respaldo por si el modelo no puso la marca. */
export function pareceSinDato(texto: string): boolean {
  const t = sinTildes(texto);
  return FRASES_SIN_DATO.some((f) => t.includes(f));
}

// Palabras que no dicen de qué trata la pregunta.
const VACIAS = new Set(
  (
    "a al algo alguien hasta desde como con cual cuales cuando cuanto cuanta cuantos cuantas de del donde el ella en entre es esa ese eso esta este esto hay la las le les lo los me mi mis necesito no o para pero por porque puedo que quien se sea ser si sin sobre su sus te tengo tiene tienen tu un una uno unos unas y ya yo quiero saber hacer hace " +
    "seria podrias podes puede pueden decime decir sabes sabe info informacion dato datos consulta pregunta ok bueno entonces otra vez osea o sea"
  ).split(/\s+/),
);

/** Raíces de las palabras con contenido de una pregunta (5 letras alcanzan para "inscripción"/"inscribirme"). */
export function raices(texto: string): { palabras: Set<string>; numeros: Set<string> } {
  const palabras = new Set<string>();
  const numeros = new Set<string>();
  for (const w of claveComparacion(texto).split(" ")) {
    if (!w) continue;
    if (/^\d+$/.test(w)) {
      numeros.add(w);
      continue;
    }
    if (w.length < 3 || VACIAS.has(w)) continue;
    palabras.add(w.slice(0, 5));
  }
  return { palabras, numeros };
}

/**
 * Qué tanto se parecen dos preguntas, de 0 a 1: la parte de las palabras con
 * contenido de la pregunta más corta que también está en la otra. Así
 * "inscripción a becas" y "hasta qué fecha me inscribo a las becas" cuentan
 * como la misma aunque la segunda tenga más palabras.
 */
export function parecido(a: string, b: string): number {
  const ra = raices(a);
  const rb = raices(b);
  // Números distintos son preguntas distintas ("materias de 2do" y "de 3er año").
  if (ra.numeros.size !== rb.numeros.size || [...ra.numeros].some((n) => !rb.numeros.has(n))) return 0;
  if (!ra.palabras.size || !rb.palabras.size) return claveComparacion(a) === claveComparacion(b) ? 1 : 0;
  let comunes = 0;
  for (const p of ra.palabras) if (rb.palabras.has(p)) comunes++;
  const menor = Math.min(ra.palabras.size, rb.palabras.size);
  // Con dos o más palabras de contenido, que coincida una sola no alcanza.
  if (menor >= 2 && comunes < 2) return 0;
  return comunes / menor;
}

/** A partir de este parecido dos preguntas cuentan como la misma. */
export const UMBRAL_PARECIDO = 0.6;

// Si la pregunta nueva es uno de estos, no es una reformulación aunque se parezca.
const NO_REFORMULA: ReadonlySet<MotivoFiltro> = new Set([
  "vacia",
  "saludo",
  "agradecimiento",
  "larga",
  "inyeccion",
  "fuera_de_tema",
]);

export interface RespuestaAnterior {
  id: string;
  origen: string | null;
  creadoEl: Date;
  pregunta: string | null;
}

/**
 * Devuelve el id de la respuesta anterior si la pregunta nueva parece la misma
 * dicha de otra forma, dentro de la ventana de minutos. Solo cuenta si la
 * respuesta anterior salió del modelo o de una pregunta frecuente (no de un
 * saludo ni de un límite).
 */
export function reformulaA(
  nueva: string,
  anterior: RespuestaAnterior | null,
  filtroNueva: MotivoFiltro | null,
  ahora = new Date(),
): string | null {
  if (!anterior || !anterior.pregunta) return null;
  if (anterior.origen !== "modelo" && anterior.origen !== "faq") return null;
  if (filtroNueva && NO_REFORMULA.has(filtroNueva)) return null;
  const minutos = (ahora.getTime() - new Date(anterior.creadoEl).getTime()) / 60000;
  if (minutos < 0 || minutos > VENTANA_REFORMULACION_MIN) return null;
  return parecido(nueva, anterior.pregunta) >= UMBRAL_PARECIDO ? anterior.id : null;
}
