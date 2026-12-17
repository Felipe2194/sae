// Perfiles iniciales por facultad. Para sumar una facultad: agregar su archivo
// acá, anotarla en frevi_facultades y anotar su organización con
// scripts/frevi-facultad.ts (ver la guía de arquitectura, "Varias facultades").

import { FACULTAD_INICIAL } from "../facultad";
import { combinarPerfil, textosDePerfil, type PerfilFacultad, type TextosFacultad } from "../perfil";
import { PERFIL_FRVM } from "./frvm";

export const PERFILES_BASE: Record<string, PerfilFacultad> = {
  frvm: PERFIL_FRVM,
};

/** Perfil de una facultad que no tiene archivo: solo lo mínimo, todo por completar. */
function perfilVacio(codigo: string, nombre: string, siglas: string): PerfilFacultad {
  return {
    codigo,
    nombre,
    siglas,
    ciudad: "",
    sae: { nombre: "Secretaría de Asuntos Estudiantiles", sigla: "SAE", confirmado: false },
    secretarias: [],
    departamentos: [],
    otras: [],
    deportes: { actividades: [], confirmado: false },
  };
}

/** Perfil efectivo: archivo de la facultad + lo cargado en la tabla. */
export function perfilDe(
  facultad: { codigo: string; nombre: string; siglas: string },
  datos: unknown,
): { perfil: PerfilFacultad; errores: string[] } {
  const base = PERFILES_BASE[facultad.codigo] ?? perfilVacio(facultad.codigo, facultad.nombre, facultad.siglas);
  return combinarPerfil(base, datos);
}

/** Textos fijos de la FRVM: los que se usan si todavía no se leyó el perfil. */
export const TEXTOS_INICIALES: TextosFacultad = textosDePerfil(PERFILES_BASE[FACULTAD_INICIAL]);
