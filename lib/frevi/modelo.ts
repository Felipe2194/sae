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

/**
 * Tope de salida por respuesta (incluye el razonamiento interno del modelo).
 * Era 8000; una respuesta de Frevi ronda los 300 a 600 tokens. Con 3000 queda
 * margen para razonar correlativas y una respuesta desbocada cuesta como mucho
 * US$ 0,0015. Se ajusta con FREVI_MAX_TOKENS.
 */
export const MAX_TOKENS_FREVI = Number(process.env.FREVI_MAX_TOKENS) > 0 ? Number(process.env.FREVI_MAX_TOKENS) : 3000;

/**
 * Duración del caché de la base. Por defecto 5 minutos. Con FREVI_CACHE_1H=1
 * dura una hora: la escritura cuesta el doble (2x en vez de 1,25x) pero cada
 * lectura renueva la hora. Conviene cuando las consultas llegan espaciadas
 * (más de 5 minutos entre una y otra), como en la prueba de la SAE.
 */
export const CACHE_BASE: { type: "ephemeral"; ttl?: "1h" } =
  process.env.FREVI_CACHE_1H === "1" ? { type: "ephemeral", ttl: "1h" } : { type: "ephemeral" };

/** Cuántos mensajes anteriores de la conversación se mandan como contexto. */
export const MAX_MENSAJES_HISTORIAL = 10;

interface Tarifa {
  entrada: number;
  salida: number;
  cacheLectura: number;
  cacheEscritura5m: number;
  cacheEscritura1h: number;
}

// Haiku 5.5: hasta 100.000 tokens de entrada por pedido, y una tarifa más cara arriba de eso.
const HAIKU_5_5_HASTA_100K: Tarifa = { entrada: 0.1, salida: 0.5, cacheLectura: 0.01, cacheEscritura5m: 0.125, cacheEscritura1h: 0.2 };
const HAIKU_5_5_MAS_100K: Tarifa = { entrada: 0.5, salida: 2.5, cacheLectura: 0.05, cacheEscritura5m: 0.625, cacheEscritura1h: 1 };
const UMBRAL_TOKENS = 100_000;

export interface UsoTokens {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  /** Desglose de la escritura de caché por duración (lo manda la API). */
  cache_creation?: { ephemeral_5m_input_tokens?: number | null; ephemeral_1h_input_tokens?: number | null } | null;
}

/** Costo en dólares de un pedido a Haiku 5.5, a partir de `usage` de la respuesta. */
export function calcularCostoUsd(uso: UsoTokens): number {
  const escritura = uso.cache_creation_input_tokens ?? 0;
  const lectura = uso.cache_read_input_tokens ?? 0;
  const totalEntrada = uso.input_tokens + escritura + lectura;
  const t = totalEntrada > UMBRAL_TOKENS ? HAIKU_5_5_MAS_100K : HAIKU_5_5_HASTA_100K;
  // Si la API desglosa la escritura, la de 1 hora se cobra aparte (2x); el resto, a 1,25x.
  const escritura1h = Math.min(uso.cache_creation?.ephemeral_1h_input_tokens ?? 0, escritura);
  const usd =
    (uso.input_tokens * t.entrada +
      (escritura - escritura1h) * t.cacheEscritura5m +
      escritura1h * t.cacheEscritura1h +
      lectura * t.cacheLectura +
      uso.output_tokens * t.salida) /
    1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

/**
 * Costo estimado (alto a propósito) de una respuesta, para reservar el gasto
 * antes de llamar al modelo. Toma el tope de salida como si se gastara entero y
 * cobra toda la entrada como escritura de caché de 1 hora (la tarifa de entrada
 * más cara), así queda por encima del costo real aunque el caché de la base haya
 * vencido y se vuelva a escribir. Antes contaba 2.000 tokens de entrada sin caché
 * y una escritura de la base lo superaba (lo encontró un modelo TLA-ts).
 * `caracteresEntrada` es el largo del pedido (instrucciones, base, historial y
 * pregunta); se cuentan 3 caracteres por token, de más para el español.
 * Después se corrige con el costo real (ver lib/frevi/repo.ts, guardarRespuesta).
 */
export function costoEstimadoReservaUsd(caracteresEntrada = 0): number {
  const tokensEntrada = Math.max(2000, Math.ceil(caracteresEntrada / 3));
  const t = tokensEntrada > UMBRAL_TOKENS ? HAIKU_5_5_MAS_100K : HAIKU_5_5_HASTA_100K;
  const usd = (MAX_TOKENS_FREVI * t.salida + tokensEntrada * Math.max(t.entrada, t.cacheEscritura1h)) / 1_000_000;
  return Math.ceil(usd * 1_000_000) / 1_000_000;
}
