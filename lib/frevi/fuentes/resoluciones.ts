// Módulos de resoluciones: rectorado (para todas las facultades) y de cada
// facultad. Reciben un lector (de dónde salen las resoluciones) para poder
// conectar la fuente real después sin tocar nada más; hoy no hay ninguno.

import { etiquetarAlcance, type FacultadIndice } from "../facultad";
import { CATALOGO_MODULOS, type FuenteCandidata, type Modulo } from "./modulos";

export interface Resolucion {
  /** "Res. 1234/2026 CS" o el identificador que use la fuente. */
  numero: string;
  titulo: string;
  /** AAAA-MM-DD */
  fecha: string;
  url?: string;
  texto?: string;
}

/** De dónde salen las resoluciones (digesto, página, carpeta). Lo implementa cada fuente real. */
export interface LectorResoluciones {
  /** Las resoluciones con fecha posterior a `desde` (o todas, si es null), más nuevas primero. */
  listarDesde(desde: string | null): Promise<Resolucion[]>;
}

const base = (tipo: Modulo["tipo"]) => CATALOGO_MODULOS.find((m) => m.tipo === tipo)!;

/**
 * Rectorado: cada resolución se etiqueta con el índice de facultades. Si
 * nombra a una o más, aplica solo a esas; si no nombra ninguna, a todas.
 */
export function moduloDigestoRectorado(lector: LectorResoluciones, indice: FacultadIndice[]): Modulo {
  return {
    ...base("digesto_rectorado"),
    estado: "automatico",
    async traerNuevas(desde) {
      const lista = await lector.listarDesde(desde);
      return lista.map(
        (r): FuenteCandidata => ({
          modulo: "digesto_rectorado",
          referencia: r.numero,
          titulo: r.titulo,
          fecha: r.fecha,
          url: r.url,
          contenido: r.texto,
          emisor: "rectorado",
          alcance: etiquetarAlcance(`${r.titulo}\n${r.texto ?? ""}`, indice),
        }),
      );
    },
  };
}

/** Resoluciones propias de una facultad: aplican solo a ella. */
export function moduloResolucionesFacultad(lector: LectorResoluciones): Modulo {
  return {
    ...base("resoluciones_facultad"),
    estado: "automatico",
    async traerNuevas(desde) {
      const lista = await lector.listarDesde(desde);
      return lista.map(
        (r): FuenteCandidata => ({
          modulo: "resoluciones_facultad",
          referencia: r.numero,
          titulo: r.titulo,
          fecha: r.fecha,
          url: r.url,
          contenido: r.texto,
          emisor: "facultad",
          alcance: [],
        }),
      );
    },
  };
}
