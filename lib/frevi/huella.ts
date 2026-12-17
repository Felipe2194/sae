// Chat público de Frevi (etapa 4): configuración y huella de quien pregunta.
//
// En el chat público no hay sesión ni se guarda quién pregunta. Para los
// límites de uso y los bloqueos se usa una huella: HMAC-SHA256 de la IP con un
// secreto que solo tiene el servidor (FREVI_HUELLA_SECRETO). Con la huella no
// se puede volver a la IP, y sin el secreto no se puede calcular la de nadie.
//
// El chat público está APAGADO salvo que se configure:
//   FREVI_PUBLICO=1
//   FREVI_PUBLICO_ORG=<uuid de la organización de la SAE en Frevi>
//   FREVI_HUELLA_SECRETO=<32 caracteres o más, al azar>

import { createHmac } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ConfigPublico =
  | { activo: true; organizacionId: string; secreto: string }
  | { activo: false; motivo: "apagado" | "mal_configurado" };

export function configPublico(env: Record<string, string | undefined> = process.env): ConfigPublico {
  if (env.FREVI_PUBLICO !== "1") return { activo: false, motivo: "apagado" };
  const organizacionId = env.FREVI_PUBLICO_ORG ?? "";
  const secreto = env.FREVI_HUELLA_SECRETO ?? "";
  if (!UUID.test(organizacionId) || secreto.length < 32) return { activo: false, motivo: "mal_configurado" };
  return { activo: true, organizacionId, secreto };
}

/**
 * IP de quien pregunta. En Vercel, x-real-ip y el primer valor de
 * x-forwarded-for los pone la plataforma. Sin ninguno, todos comparten la
 * misma huella (y los mismos límites), que es lo prudente.
 */
export function ipDelPedido(encabezados: Headers): string {
  const real = encabezados.get("x-real-ip")?.trim();
  if (real) return real;
  const reenviada = encabezados.get("x-forwarded-for")?.split(",")[0]?.trim();
  return reenviada || "desconocida";
}

export function huellaDeIp(ip: string, secreto: string): string {
  return createHmac("sha256", secreto).update(`frevi-publico|${ip}`).digest("hex");
}

export const esHuella = (v: string) => /^[0-9a-f]{64}$/.test(v);
