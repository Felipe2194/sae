// Módulos de carga: uno por tipo de fuente. Cada uno trae documentos nuevos
// con su emisor y alcance, y entran a Frevi como BORRADOR (la SAE revisa y
// aprueba en la bandeja; nada se publica solo).
//
// Cada facultad activa los suyos. El de rectorado es el mismo para todas:
// trae las últimas resoluciones y las etiqueta por facultad con el índice de
// nombres y alias (lib/frevi/facultad.ts, etiquetarAlcance).
//
// Estado hoy (12/2026): ningún módulo lee una fuente sola todavía. Los de
// Drive, Instagram y mails se hacen a mano con las sesiones de la PC (como el
// relevamiento de Instagram). Los de resoluciones quedan con la interfaz
// lista: falta conectar un lector real (digesto de rectorado, resoluciones
// de la facultad), que se suma sin tocar el resto.

import type { Emisor } from "../facultad";

export const TIPOS_MODULO = [
  "digesto_rectorado",
  "resoluciones_facultad",
  "drive",
  "instagram",
  "mail",
  "web",
  "manual",
] as const;
export type TipoModulo = (typeof TIPOS_MODULO)[number];

/** Un documento que trae un módulo, antes de entrar a la base. */
export interface FuenteCandidata {
  modulo: TipoModulo;
  /** Identificador estable dentro del módulo (n.º de resolución, id de Drive, dirección). */
  referencia: string;
  titulo: string;
  /** AAAA-MM-DD */
  fecha?: string;
  url?: string;
  contenido?: string;
  emisor: Emisor;
  alcance: string[];
}

export type EstadoModulo = "automatico" | "a_mano" | "falta_lector";

export interface Modulo {
  tipo: TipoModulo;
  emisor: Emisor;
  nombre: string;
  estado: EstadoModulo;
  /** Cómo se carga hoy, en palabras de la SAE. */
  comoSeCarga: string;
  /** Trae lo nuevo desde la fecha dada (null: todo). Solo los automáticos. */
  traerNuevas?: (desde: string | null) => Promise<FuenteCandidata[]>;
}

/** Catálogo de módulos. Los que leen solos se arman con su lector (rectorado.ts). */
export const CATALOGO_MODULOS: Omit<Modulo, "traerNuevas">[] = [
  {
    tipo: "digesto_rectorado",
    emisor: "rectorado",
    nombre: "Resoluciones de rectorado",
    estado: "falta_lector",
    comoSeCarga: "Falta conectar la fuente del digesto. La interfaz ya etiqueta cada resolución por facultad y la deja en borrador.",
  },
  {
    tipo: "resoluciones_facultad",
    emisor: "facultad",
    nombre: "Resoluciones de la facultad",
    estado: "falta_lector",
    comoSeCarga: "Falta conectar la fuente de la facultad (Consejo Directivo, Decanato).",
  },
  {
    tipo: "drive",
    emisor: "facultad",
    nombre: "Carpeta de Drive",
    estado: "a_mano",
    comoSeCarga: "Se sube a la carpeta Fuentes Frevi y se pasa a Markdown; después se carga como borrador.",
  },
  {
    tipo: "instagram",
    emisor: "facultad",
    nombre: "Mensajes de Instagram",
    estado: "a_mano",
    comoSeCarga: "Exportación de mensajes procesada en la PC (preguntas, variantes y fichas en borrador).",
  },
  {
    tipo: "mail",
    emisor: "facultad",
    nombre: "Mails de la secretaría",
    estado: "a_mano",
    comoSeCarga: "Relevamiento de consultas por mail procesado en la PC.",
  },
  { tipo: "web", emisor: "facultad", nombre: "Sitio de la facultad", estado: "falta_lector", comoSeCarga: "Pendiente." },
  { tipo: "manual", emisor: "facultad", nombre: "Carga a mano", estado: "a_mano", comoSeCarga: "Desde la bandeja de revisión." },
];

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Slug del borrador que sale de una fuente: prefijo por módulo y referencia legible. */
export function slugDeFuente(modulo: TipoModulo, referencia: string): string {
  const prefijo: Record<TipoModulo, string> = {
    digesto_rectorado: "rect",
    resoluciones_facultad: "res",
    drive: "drive",
    instagram: "ig",
    mail: "mail",
    web: "web",
    manual: "manual",
  };
  const cuerpo = sinTildes(referencia)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${prefijo[modulo]}-${cuerpo || "sin-referencia"}`;
}
