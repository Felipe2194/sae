// Qué puede hacer cada rol de Frevi (frevi_roles en la base de SAE).
// Cada rol incluye lo del anterior: probador < editor < aprobador < admin.
//
// - probador: chatea y marca respuestas (bien / mal, con la corrección).
// - editor: además revisa la bandeja, propone preguntas frecuentes y pruebas, descarta marcas.
// - aprobador: además aprueba preguntas frecuentes y publica una versión nueva.
// - admin: además levanta bloqueos.

export type RolFrevi = "probador" | "editor" | "aprobador" | "admin";
export type AccionFrevi = "marcar" | "revisar" | "aprobar" | "publicar" | "desbloquear";

const NIVEL: Record<RolFrevi, number> = { probador: 1, editor: 2, aprobador: 3, admin: 4 };
const MINIMO: Record<AccionFrevi, RolFrevi> = {
  marcar: "probador",
  revisar: "editor",
  aprobar: "aprobador",
  publicar: "aprobador",
  desbloquear: "admin",
};

export function esRolFrevi(v: unknown): v is RolFrevi {
  return typeof v === "string" && v in NIVEL;
}

export function puede(rol: string | null | undefined, accion: AccionFrevi): boolean {
  return esRolFrevi(rol) && NIVEL[rol] >= NIVEL[MINIMO[accion]];
}
