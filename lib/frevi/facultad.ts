// Varias facultades (db/frevi/007_frevi_facultades.sql).
//
// La organización de SAE sigue siendo la que separa los datos; la facultad es
// el nivel de arriba. Cada dato que lee el chat dice quién lo emite y a quién
// aplica:
// - emisor "facultad": lo cargó la facultad y aplica solo a ella (alcance vacío);
// - emisor "rectorado": una resolución u otro dato de rectorado. Con alcance
//   vacío aplica a TODAS las facultades; con alcance ["frvm"], solo a esas.
//
// Frevi contesta con lo propio de su facultad más lo de rectorado que le
// aplica, y nunca con lo de otra facultad.

export type Emisor = "facultad" | "rectorado";

/** Hoy la única. Las filas viejas y las organizaciones sin anotar quedan acá. */
export const FACULTAD_INICIAL = "frvm";

/** Mismo formato que el check de frevi_facultades.codigo. */
export const CODIGO_FACULTAD = /^[a-z][a-z0-9]{1,11}$/;

export function esCodigoFacultad(v: string): boolean {
  return CODIGO_FACULTAD.test(v) && v !== "rectorado";
}

export interface Alcanzable {
  emisor: Emisor;
  /** Códigos de facultad. Vacío en un dato de rectorado = todas. */
  alcance: string[];
  /** Facultad que lo cargó y lo mantiene. */
  facultad: string;
}

/** ¿Este dato se puede usar para contestar en `facultad`? */
export function aplicaA(dato: Alcanzable, facultad: string): boolean {
  if (dato.emisor === "facultad") return dato.facultad === facultad;
  return dato.alcance.length === 0 || dato.alcance.includes(facultad);
}

/** Texto corto para mostrar a quién aplica un dato. */
export function describirAlcance(dato: Pick<Alcanzable, "emisor" | "alcance" | "facultad">): string {
  if (dato.emisor === "facultad") return `Solo ${dato.facultad.toUpperCase()}`;
  if (dato.alcance.length === 0) return "Rectorado · todas las facultades";
  return `Rectorado · ${dato.alcance.map((f) => f.toUpperCase()).join(", ")}`;
}

/**
 * Valida emisor y alcance como los checks de la base: lo de una facultad no
 * lleva alcance; el alcance solo nombra facultades válidas, sin repetir.
 */
export function validarAlcance(emisor: string, alcance: string[]): string | null {
  if (emisor !== "facultad" && emisor !== "rectorado") return "El emisor tiene que ser facultad o rectorado.";
  if (emisor === "facultad" && alcance.length > 0) return "Un dato de la facultad aplica solo a ella: va sin alcance.";
  const mal = alcance.find((a) => !esCodigoFacultad(a));
  if (mal !== undefined) return `Código de facultad inválido en el alcance: ${mal}`;
  if (new Set(alcance).size !== alcance.length) return "El alcance tiene facultades repetidas.";
  return null;
}

export interface FacultadIndice {
  codigo: string;
  nombre: string;
  siglas: string;
  alias: string[];
}

const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const escaparRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Índice de facultades para las resoluciones de rectorado: busca en el texto
 * el nombre, las siglas o los alias de cada facultad (palabra entera, sin
 * importar tildes ni mayúsculas). Si nombra una o más, la resolución aplica
 * solo a esas; si no nombra ninguna, aplica a todas (alcance vacío).
 *
 * Es una propuesta para el borrador: la SAE la confirma antes de aprobar.
 */
export function etiquetarAlcance(texto: string, facultades: FacultadIndice[]): string[] {
  const plano = sinTildes(texto);
  const encontradas = facultades.filter((f) =>
    [f.nombre, f.siglas, ...f.alias]
      .map((t) => sinTildes(t).trim())
      .filter((t) => t.length >= 3)
      .some((t) => new RegExp(`(^|[^a-z0-9])${escaparRegex(t)}($|[^a-z0-9])`).test(plano)),
  );
  return encontradas.map((f) => f.codigo).sort();
}
