// Llama a Claude con streaming y devuelve el texto, los tokens usados y el costo.
// No toca la base de datos: eso lo hace la ruta (app/api/frevi/chat/route.ts).

import Anthropic from "@anthropic-ai/sdk";
import { calcularCostoUsd, type UsoTokens } from "./modelo";
import { RESPUESTA_RECHAZO } from "./pedido";

export interface ResultadoChat {
  texto: string;
  uso: UsoTokens;
  costoUsd: number;
  stopReason: string | null;
}

let clienteCompartido: Anthropic | null = null;

/** Cliente de la API. La clave sale SOLO de la variable de entorno ANTHROPIC_API_KEY. */
export function clienteAnthropic(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("Falta ANTHROPIC_API_KEY en las variables de entorno.");
  }
  clienteCompartido ??= new Anthropic();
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

  const uso: UsoTokens = {
    input_tokens: final.usage.input_tokens,
    output_tokens: final.usage.output_tokens,
    cache_creation_input_tokens: final.usage.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: final.usage.cache_read_input_tokens ?? 0,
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
