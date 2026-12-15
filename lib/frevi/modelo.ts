// Modelo y precios de Frevi. Precios de la API de Anthropic por millón de tokens,
// revisados el 14/12/2026 (Claude Haiku 5.5). Revisar la página de precios antes
// de presupuestar: si cambian, se cambian solo acá.

/**
 * Por dónde se llama a Claude. Por defecto, directo a la API de Anthropic (ANTHROPIC_API_KEY).
 * Con FREVI_VIA_GATEWAY=1 pasa por el AI Gateway de Vercel (AI_GATEWAY_API_KEY), que cobra
 * Vercel. Es un desvío momentáneo: para volver a Anthropic directo alcanza con sacar la variable.
 * El gateway pasa tal cual el caché de prompts y el resto del pedido; cambia solo el nombre del modelo.
 */
export const VIA_GATEWAY = process.env.FREVI_VIA_GATEWAY === "1";
export const URL_GATEWAY = "https://ai-gateway.vercel.sh";

/** Nombre del modelo según el camino: el gateway usa "proveedor/modelo". */
export function modeloPorDefecto(directo: string, gateway: string): string {
  return VIA_GATEWAY ? gateway : directo;
}

export const MODELO_FREVI = process.env.FREVI_MODELO || modeloPorDefecto("claude-haiku-5-5", "anthropic/claude-haiku-5.5");

/** Esfuerzo de razonamiento. "low" alcanza para consultas; subir a "medium" si fallan correlativas. */
export type Esfuerzo = "low" | "medium" | "high";
const ESFUERZOS: readonly Esfuerzo[] = ["low", "medium", "high"];
// Vacía o con un valor que no existe, vuelve a "low" en vez de mandarle a la API algo inválido.
export const ESFUERZO_FREVI: Esfuerzo = ESFUERZOS.includes(process.env.FREVI_ESFUERZO as Esfuerzo)
  ? (process.env.FREVI_ESFUERZO as Esfuerzo)
  : "low";

/** Tope de salida por respuesta (incluye el razonamiento interno del modelo). */
export const MAX_TOKENS_FREVI = 8000;

/** Cuántos mensajes anteriores de la conversación se mandan como contexto. */
export const MAX_MENSAJES_HISTORIAL = 10;

interface Tarifa {
  entrada: number;
  salida: number;
  cacheLectura: number;
  cacheEscritura5m: number;
}

// Haiku 5.5: hasta 100.000 tokens de entrada por pedido, y una tarifa más cara arriba de eso.
const HAIKU_5_5_HASTA_100K: Tarifa = { entrada: 0.1, salida: 0.5, cacheLectura: 0.01, cacheEscritura5m: 0.125 };
const HAIKU_5_5_MAS_100K: Tarifa = { entrada: 0.5, salida: 2.5, cacheLectura: 0.05, cacheEscritura5m: 0.625 };
const UMBRAL_TOKENS = 100_000;

export interface UsoTokens {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

/** Costo en dólares de un pedido a Haiku 5.5, a partir de `usage` de la respuesta. */
export function calcularCostoUsd(uso: UsoTokens): number {
  const escritura = uso.cache_creation_input_tokens ?? 0;
  const lectura = uso.cache_read_input_tokens ?? 0;
  const totalEntrada = uso.input_tokens + escritura + lectura;
  const t = totalEntrada > UMBRAL_TOKENS ? HAIKU_5_5_MAS_100K : HAIKU_5_5_HASTA_100K;
  const usd =
    (uso.input_tokens * t.entrada +
      escritura * t.cacheEscritura5m +
      lectura * t.cacheLectura +
      uso.output_tokens * t.salida) /
    1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}
