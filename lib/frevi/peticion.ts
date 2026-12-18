// Controles del pedido HTTP comunes a las rutas de Frevi (chat de prueba, chat
// público y Bien/Mal de alumnos). Salieron de la prueba de ataque del 18/12/2026.
//
// - Tipo de contenido: tiene que ser EXACTAMENTE application/json. Antes se
//   aceptaba cualquier valor que "contuviera" application/json, y
//   "text/plain; charset=application/json" pasaba. Ese valor el navegador lo
//   manda desde cualquier página sin pedir permiso (es un pedido "simple" de
//   CORS), así que una página ajena podía hacer que cada visitante le mandara
//   preguntas a Frevi desde su propia conexión: un ataque repartido entre miles
//   de IPs que ningún tope por red frena.
// - Origen: si el navegador avisa que el pedido viene de otro sitio
//   (Sec-Fetch-Site: cross-site), se corta. Lo mandan todos los navegadores
//   actuales; un script fuera del navegador no lo manda y lo frenan los topes.
// - Tamaño: el cuerpo se lee de a pedazos y se corta a los MAX_CUERPO bytes, en
//   lugar de cargar en memoria lo que venga (en un servidor propio no hay un
//   tope de la plataforma como el de 4,5 MB de Vercel).

import { createHash, timingSafeEqual } from "node:crypto";

/** Una pregunta entra en 4.000 caracteres; con JSON, escapes y emojis sobra con 64 KB. */
export const MAX_CUERPO = 64 * 1024;

/** ¿El Content-Type es application/json (con parámetros opcionales, como charset)? */
export function esTipoJson(valor: string | null): boolean {
  if (!valor) return false;
  const esencia = valor.split(";")[0]?.trim().toLowerCase();
  return esencia === "application/json";
}

/** ¿El navegador dice que el pedido sale de otra página (otro sitio)? */
export function vieneDeOtroSitio(encabezados: Headers): boolean {
  return encabezados.get("sec-fetch-site")?.toLowerCase() === "cross-site";
}

export type LecturaJson = { ok: true; valor: unknown } | { ok: false; estado: 400 | 413; mensaje: string };

/** Lee el cuerpo como JSON sin pasar de `max` bytes. */
export async function leerJsonLimitado(req: Request, max = MAX_CUERPO): Promise<LecturaJson> {
  const declarado = Number(req.headers.get("content-length"));
  if (Number.isFinite(declarado) && declarado > max) {
    return { ok: false, estado: 413, mensaje: "El mensaje es demasiado grande." };
  }
  if (!req.body) return { ok: false, estado: 400, mensaje: "El cuerpo tiene que ser JSON." };
  const lector = req.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await lector.cancel().catch(() => {});
      return { ok: false, estado: 413, mensaje: "El mensaje es demasiado grande." };
    }
    partes.push(value);
  }
  try {
    const texto = new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(partes));
    return { ok: true, valor: JSON.parse(texto) };
  } catch {
    return { ok: false, estado: 400, mensaje: "El cuerpo tiene que ser JSON." };
  }
}

/**
 * Compara "Authorization: Bearer <CRON_SECRET>" en tiempo constante (que una
 * comparación normal no deje adivinar el secreto letra por letra por lo que tarda).
 */
export function autorizadoCron(encabezado: string | null, secreto: string | undefined): boolean {
  if (!secreto || !encabezado) return false;
  const esperado = createHash("sha256").update(`Bearer ${secreto}`).digest();
  const recibido = createHash("sha256").update(encabezado).digest();
  return timingSafeEqual(esperado, recibido);
}
