// Llama a Claude con streaming y devuelve el texto, los tokens usados y el costo.
// No toca la base de datos: eso lo hace la ruta (app/api/frevi/chat/route.ts).

import Anthropic from "@anthropic-ai/sdk";
import { calcularCostoUsd, URL_GATEWAY, VIA_GATEWAY, type UsoTokens } from "./modelo";
import { RESPUESTA_RECHAZO } from "./pedido";

export interface ResultadoChat {
  texto: string;
  uso: UsoTokens;
  costoUsd: number;
  stopReason: string | null;
}

let clienteCompartido: Anthropic | null = null;

/**
 * Cliente de la API. Las claves salen SOLO de variables de entorno: ANTHROPIC_API_KEY
 * (directo) o, con FREVI_VIA_GATEWAY=1, AI_GATEWAY_API_KEY (AI Gateway de Vercel).
 */
export function clienteAnthropic(): Anthropic {
  if (clienteCompartido) return clienteCompartido;
  if (VIA_GATEWAY) {
    const apiKey = process.env.AI_GATEWAY_API_KEY;
    if (!apiKey) {
      throw new Error("FREVI_VIA_GATEWAY=1 pero falta AI_GATEWAY_API_KEY en las variables de entorno.");
    }
    clienteCompartido = new Anthropic({ apiKey, baseURL: URL_GATEWAY });
  } else {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error("Falta ANTHROPIC_API_KEY en las variables de entorno.");
    }
    clienteCompartido = new Anthropic();
  }
  return clienteCompartido;
}

/**
 * Manda el pedido y va pasando el texto a `alTexto` a medida que llega.
 * Si el modelo se niega (stop_reason "refusal"), devuelve una respuesta fija que deriva a la SAE.
 */
export async function responderFrevi(
  pedido: Anthropic.MessageCreateParamsNonStreaming,
  alTexto: (fragmento: string) => void = () => {},
  cliente: Anthropic = clienteAnthropic(),
): Promise<ResultadoChat> {
  const stream = cliente.messages.stream(pedido);
  stream.on("text", alTexto);
  const final = await stream.finalMessage();

  // Desglose por duración del caché (5 min / 1 hora), para cobrar bien la escritura de 1 hora.
  const desglose = (final.usage as { cache_creation?: UsoTokens["cache_creation"] }).cache_creation;
  const uso: UsoTokens = {
    input_tokens: final.usage.input_tokens,
    output_tokens: final.usage.output_tokens,
    cache_creation_input_tokens: final.usage.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: final.usage.cache_read_input_tokens ?? 0,
    ...(desglose ? { cache_creation: desglose } : {}),
  };

  let texto = final.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

  if (final.stop_reason === "refusal") {
    // Puede haber llegado texto parcial antes del rechazo: se descarta y se manda la respuesta fija.
    texto = RESPUESTA_RECHAZO;
    alTexto(`\n\n${RESPUESTA_RECHAZO}`);
  } else if (final.stop_reason === "max_tokens" && !texto.trim()) {
    texto = "No llegué a armar la respuesta. Probá preguntar de nuevo, más corto.";
    alTexto(texto);
  }

  return { texto, uso, costoUsd: calcularCostoUsd(uso), stopReason: final.stop_reason };
}
