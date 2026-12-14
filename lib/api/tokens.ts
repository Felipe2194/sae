import { createHash, randomBytes } from "node:crypto";

// Formato: "sae_" + 32 bytes aleatorios en base64url (43 caracteres). El
// prefijo fijo deja reconocer el token a simple vista (y a los escáneres de
// secretos filtrados), y la parte aleatoria hace inútil adivinarlo.
const PREFIJO = "sae_";
const FORMATO = /^sae_[A-Za-z0-9_-]{43}$/;

export function generarToken(): {
  token: string;
  hash: string;
  prefijo: string;
} {
  const token = PREFIJO + randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token), prefijo: token.slice(0, 12) };
}

// SHA-256 alcanza (no bcrypt): el token tiene 256 bits de azar, no es una
// contraseña elegida por una persona que haya que proteger de diccionarios,
// y así la búsqueda por hash es un índice único en vez de comparar uno a uno.
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function formatoValido(token: string): boolean {
  return FORMATO.test(token);
}

export const MAX_TOKENS_ACTIVOS = 10;
