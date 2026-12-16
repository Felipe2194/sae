// Ordena el texto de la pregunta antes de mandarlo al modelo y de guardarlo:
// saca caracteres invisibles, junta espacios, acomoda la puntuación, pasa a
// minúscula lo que está TODO EN MAYÚSCULAS y separa palabras pegadas
// ("cuandoempiezanlasclases") usando el vocabulario de la propia base.
//
// Es determinista y no llama a ningún modelo. No corrige ortografía: el modelo
// entiende "kuando" o "sin tilde" igual; lo que sí se arregla es lo que ensucia
// los filtros, la búsqueda en preguntas frecuentes y la lectura del equipo.

/** Siglas que vuelven a mayúscula después de bajar un texto gritado. */
const SIGLAS = [
  "UTN", "FRVM", "SAE", "ISI", "IEM", "IQ", "LAR", "DNI", "CUIL", "CUIT", "PPS", "PDF", "UNVM",
];

/** Palabras comunes de las preguntas, para separar texto pegado aunque no estén en la base. */
const PALABRAS_COMUNES = `
a al algo alguna alguno ante antes aprobar aprobe aprobé año años beca becas bien
cada carrera cierra clase clases como cómo con cual cuál cuales cuáles cuando cuándo
cuanto cuánto cuantas cuántas cuantos cuántos curso cursar cursada de del debo desde
donde dónde dos el ella en entre es esta está estan están este esto examen fecha
fechas final finales hago hasta hay horario horarios inscribir inscribirme
inscripcion inscripción inscripciones la las le lo los materia materias me mesa
mesas mi mis muy necesito no nota o para pasa pedir plazo plazos poder por porque
puede pueden puedo que qué quiero rendir requisito requisitos se secretaria
secretaría ser si sí sin sobre son su sus tengo tiene tienen tramite trámite
tramites trámites un una uno y ya yo empiezan empieza termina terminan
`;

const INVISIBLES = /[​-‍⁠﻿­]/g;
// Controles salvo salto de línea y tabulación.
const CONTROLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Minúscula y sin tildes: para comparar palabras sin que importe cómo se escribieron. */
export function sinTildes(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

/** Arma el vocabulario (sin tildes) con las palabras de la base y las comunes. */
export function armarVocabulario(...textos: string[]): Set<string> {
  const vocab = new Set<string>();
  for (const t of [PALABRAS_COMUNES, ...textos]) {
    for (const p of sinTildes(t).match(/\p{L}+/gu) ?? []) {
      if (p.length >= 2 || p === "a" || p === "y" || p === "o") vocab.add(p);
    }
  }
  return vocab;
}

/**
 * Separa una palabra larga que no existe en el vocabulario en palabras que sí
 * existen, con la menor cantidad de partes. Si no hay una separación completa,
 * la deja como está (mejor no tocar que inventar).
 */
export function separarPegadas(palabra: string, vocab: Set<string>): string {
  const base = sinTildes(palabra);
  // sinTildes puede cambiar el largo si la palabra trae letras compuestas raras.
  if (base.length !== palabra.length || base.length < 10 || vocab.has(base)) return palabra;

  const n = base.length;
  // mejor[i] = menor cantidad de partes para cubrir base[0..i)
  const mejor: number[] = new Array(n + 1).fill(Infinity);
  const corte: number[] = new Array(n + 1).fill(-1);
  mejor[0] = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = Math.max(0, i - 20); j < i; j++) {
      if (mejor[j] === Infinity) continue;
      const parte = base.slice(j, i);
      if (!vocab.has(parte)) continue;
      // Una letra suelta solo si es "a", "y" u "o".
      if (parte.length === 1 && !"ayo".includes(parte)) continue;
      if (mejor[j] + 1 < mejor[i]) {
        mejor[i] = mejor[j] + 1;
        corte[i] = j;
      }
    }
  }
  if (mejor[n] === Infinity || mejor[n] < 2) return palabra;
  // Demasiadas partes cortas suele ser una separación forzada.
  if (mejor[n] > Math.ceil(n / 3)) return palabra;

  const partes: string[] = [];
  for (let i = n; i > 0; i = corte[i]) partes.unshift(palabra.slice(corte[i], i));
  return partes.join(" ");
}

function estaGritado(texto: string): boolean {
  const letras = texto.match(/\p{L}/gu) ?? [];
  if (letras.length < 6) return false;
  const mayus = letras.filter((l) => l !== l.toLowerCase()).length;
  return mayus / letras.length >= 0.8;
}

function bajarGritado(texto: string): string {
  let t = texto.toLowerCase();
  // Mayúscula al principio de cada oración (después de . ? ! ¿ ¡ o al inicio).
  t = t.replace(/(^|[.?!]\s+|[¿¡])(\p{Ll})/gu, (_, antes: string, letra: string) => antes + letra.toUpperCase());
  for (const sigla of SIGLAS) {
    t = t.replace(new RegExp(`(?<!\\p{L})${sigla}(?!\\p{L})`, "giu"), sigla);
  }
  return t;
}

/**
 * Deja la pregunta prolija. `vocab` es opcional: sin él no se separan palabras pegadas.
 * Nunca cambia números, mails ni links (no mete espacios después de un punto).
 */
export function normalizarPregunta(texto: string, vocab?: Set<string>): string {
  let t = texto.normalize("NFC").replace(INVISIBLES, "").replace(CONTROLES, "").replace(/\t/g, " ");

  // Espacios: uno solo entre palabras, sin espacios al borde de cada línea, máximo una línea en blanco.
  t = t
    .split("\n")
    .map((l) => l.replace(/ {2,}/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Letras repetidas de más ("holaaaaa", "porfaaa"): tres o más iguales quedan en dos.
  // No se toca nada que parezca mail, link o código ("www.", "aaa123").
  t = t.replace(/\S+/g, (w) => (/[@/\\\d]|\.\p{L}/u.test(w) ? w : w.replace(/(\p{L})\1{2,}/gu, "$1$1")));
  // Signos repetidos: "???" -> "?", "!!!" -> "!", "....." -> "...".
  t = t.replace(/([?!¿¡,;])\1+/g, "$1").replace(/\.{4,}/g, "...");
  // Sin espacio antes de la puntuación, y con espacio después de , ; ? ! cuando sigue una letra.
  t = t.replace(/ +([,;:?!.])/g, "$1");
  t = t.replace(/([,;?!])(\p{L}|¿|¡)/gu, "$1 $2");

  if (estaGritado(t)) t = bajarGritado(t);

  if (vocab && vocab.size) {
    t = t.replace(/\p{L}{10,}/gu, (palabra) => separarPegadas(palabra, vocab));
  }
  return t;
}

/**
 * Clave para comparar preguntas: minúscula, sin tildes, sin signos y sin
 * muletillas del principio ("hola", "che", "buenas", "una consulta").
 */
export function claveComparacion(texto: string): string {
  let t = sinTildes(texto)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const muletillas = /^(hola|buenas|buen dia|buenas tardes|buenas noches|che|frevi|una consulta|consulta|disculpa|perdon)\s+/;
  for (let i = 0; i < 4 && muletillas.test(t); i++) t = t.replace(muletillas, "");
  return t.replace(/\s+(gracias|por favor|porfa)$/, "").trim();
}
