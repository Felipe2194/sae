// Chat público de Frevi (etapa 4): configuración y huella de quien pregunta.
//
// En el chat público no hay sesión ni se guarda quién pregunta. Para los
// límites de uso y los bloqueos se usan dos huellas, HMAC-SHA256 con un secreto
// que solo tiene el servidor (FREVI_HUELLA_SECRETO). Con una huella no se puede
// volver al dato original, y sin el secreto no se puede calcular la de nadie.
//
// - Huella de la persona: sale de una cookie firmada del dispositivo
//   (frevi_dispositivo, un número al azar, HttpOnly, 1 año). Los límites de cada
//   alumno (ráfaga, minuto, hora, día, conversación) van por acá. Así, en el
//   wifi de la facultad, donde cientos de alumnos salen por la misma IP, uno que
//   abusa no traba a los demás.
// - Huella de la red: sale de la IP. Tiene su propio tope, alto (lib/frevi/
//   guardia.ts, redPorMinuto y redPorHora). Quien borra la cookie, abre otra
//   ventana o usa varios dispositivos desde la misma conexión empieza una
//   huella de persona nueva, pero sigue sumando en la de la red.
//
// El chat público está APAGADO salvo que se configure:
//   FREVI_PUBLICO=1
//   FREVI_PUBLICO_ORG=<uuid de la organización de la SAE en Frevi>
//   FREVI_HUELLA_SECRETO=<32 caracteres o más, al azar>

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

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
 * IP de quien pregunta. En Vercel, x-real-ip la pone la plataforma (pisa la que
 * mande el cliente). Sin x-real-ip se usa el ÚLTIMO valor de x-forwarded-for, que
 * es el que agrega el proxy propio: el primero lo puede escribir cualquiera.
 * En un servidor propio, el proxy (nginx, Traefik) tiene que PISAR x-real-ip con
 * la IP real; si la deja pasar tal cual, cada pedido puede inventarse una IP.
 * Sin ninguno, todos comparten la misma huella (y los mismos límites), que es lo prudente.
 */
export function ipDelPedido(encabezados: Headers): string {
  const real = encabezados.get("x-real-ip")?.trim();
  if (real) return real;
  const reenviada = encabezados.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return reenviada || "desconocida";
}

/** Expande una IPv6 a sus 8 grupos (sin ceros abreviados). Null si no es IPv6 válida. */
function gruposIpv6(ip: string): string[] | null {
  const sinZona = ip.split("%")[0].replace(/^\[|\]$/g, "");
  if (!sinZona.includes(":")) return null;
  const [izq, der, sobra] = sinZona.split("::");
  if (sobra !== undefined) return null;
  const a = izq ? izq.split(":") : [];
  const b = der !== undefined ? (der ? der.split(":") : []) : [];
  if (der === undefined && a.length !== 8) return null;
  const faltan = 8 - a.length - b.length;
  if (faltan < 0) return null;
  const grupos = [...a, ...Array(der !== undefined ? faltan : 0).fill("0"), ...b];
  return grupos.length === 8 && grupos.every((g) => /^[0-9a-f]{1,4}$/i.test(g)) ? grupos.map((g) => g.toLowerCase().padStart(4, "0")) : null;
}

/**
 * La "red" de una IP para los topes: la IPv4 entera, o el prefijo /64 de una
 * IPv6. Un solo cliente IPv6 suele tener un /64 entero (18 trillones de
 * direcciones): contar por dirección le daba un tope de red nuevo en cada pedido.
 */
export function redDeIp(ip: string): string {
  const mapeada = /^(?:::ffff:)(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip.trim());
  if (mapeada) return mapeada[1];
  const grupos = gruposIpv6(ip.trim());
  return grupos ? `${grupos.slice(0, 4).join(":")}::/64` : ip.trim();
}

export function huellaDeIp(ip: string, secreto: string): string {
  return createHmac("sha256", secreto).update(`frevi-publico|${redDeIp(ip)}`).digest("hex");
}

export const esHuella = (v: string) => /^[0-9a-f]{64}$/.test(v);

// ── Cookie del dispositivo ───────────────────────────────────────────────────

export const COOKIE_DISPOSITIVO = "frevi_dispositivo";
const UN_ANIO = 60 * 60 * 24 * 365;

const firmar = (id: string, secreto: string) =>
  createHmac("sha256", secreto).update(`frevi-cookie|${id}`).digest("hex").slice(0, 32);

/** Valor nuevo de la cookie: id al azar y su firma. */
export function nuevoDispositivo(secreto: string): { id: string; valor: string } {
  const id = randomBytes(16).toString("hex");
  return { id, valor: `${id}.${firmar(id, secreto)}` };
}

/** Lee y verifica la cookie del dispositivo. Una cookie inventada o cambiada no vale. */
export function dispositivoDelPedido(encabezados: Headers, secreto: string): string | null {
  const galletas = encabezados.get("cookie") ?? "";
  const par = galletas
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE_DISPOSITIVO}=`));
  const valor = par?.slice(COOKIE_DISPOSITIVO.length + 1) ?? "";
  const m = /^([0-9a-f]{32})\.([0-9a-f]{32})$/.exec(valor);
  if (!m) return null;
  const esperada = Buffer.from(firmar(m[1], secreto));
  const recibida = Buffer.from(m[2]);
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida) ? m[1] : null;
}

export function huellaDeDispositivo(id: string, secreto: string): string {
  return createHmac("sha256", secreto).update(`frevi-dispositivo|${id}`).digest("hex");
}

/** Encabezado Set-Cookie del dispositivo. Secure siempre: el chat va por HTTPS. */
export function cookieDispositivo(valor: string): string {
  return `${COOKIE_DISPOSITIVO}=${valor}; Path=/; Max-Age=${UN_ANIO}; HttpOnly; Secure; SameSite=Lax`;
}

/**
 * Quién pregunta en el chat público: huella del dispositivo (para sus límites)
 * y de la red (para el tope de la red). Si no trae una cookie válida, se le da
 * una nueva y la ruta la manda en la respuesta (`nuevaCookie`).
 */
export function quienPublico(
  encabezados: Headers,
  secreto: string,
): { huella: string; red: string; nuevaCookie: string | null } {
  const red = huellaDeIp(ipDelPedido(encabezados), secreto);
  const existente = dispositivoDelPedido(encabezados, secreto);
  if (existente) return { huella: huellaDeDispositivo(existente, secreto), red, nuevaCookie: null };
  const nuevo = nuevoDispositivo(secreto);
  return { huella: huellaDeDispositivo(nuevo.id, secreto), red, nuevaCookie: cookieDispositivo(nuevo.valor) };
}
