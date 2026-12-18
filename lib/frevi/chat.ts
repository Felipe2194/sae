// Llama a Claude con streaming y devuelve el texto, los tokens usados y el costo.
// No toca la base de datos: eso lo hace la ruta (app/api/frevi/chat/route.ts).

import Anthropic from "@anthropic-ai/sdk";
import { calcularCostoUsd, URL_GATEWAY, VIA_GATEWAY, type UsoTokens } from "./modelo";
import { MARCA_REGLAS, RESPUESTA_RECHAZO } from "./pedido";
import { pareceSinDato, quitarMarcaSinDato, sinMarca } from "./senales";

// Marcadores de fuga de configuración: si el modelo los escribe, está copiando
// el bloque de reglas fijas. No se emiten al estudiante y se cortan.
const MARCADORES_FUGA = [MARCA_REGLAS.toLowerCase(), "<reglas_fijas"];
// Cola que se retiene sin emitir, por si un marcador llega partido entre fragmentos.
// Tiene que ser mayor que el marcador más largo.
const COLA_FUGA = 32;

function hayFuga(texto: string): boolean {
  const t = texto.toLowerCase();
  return MARCADORES_FUGA.some((m) => t.includes(m));
}

export interface ResultadoChat {
  texto: string;
  uso: UsoTokens;
  costoUsd: number;
  stopReason: string | null;
  /** Frevi dijo que la base no tenía el dato (marca oculta o frase de respaldo). */
  sinDato: boolean;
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
 *
 * - Si el modelo se niega (stop_reason "refusal"), devuelve una respuesta fija que deriva a la SAE.
 * - Si el modelo empieza a copiar el bloque de reglas (fuga de configuración por
 *   prompt injection), no se emite nada de eso: se corta y se deriva a la SAE.
 *   Se retiene una cola de ${COLA_FUGA} caracteres sin emitir para que el
 *   marcador nunca llegue al estudiante, aunque venga partido entre fragmentos.
 * - `signal` permite cortar la generación si el estudiante cierra la conexión,
 *   para no seguir gastando tokens (OWASP LLM10). Al abortar, finalMessage()
 *   lanza y la ruta no guarda la respuesta: queda cobrado el estimado reservado.
 */
export async function responderFrevi(
  pedido: Anthropic.MessageCreateParamsNonStreaming,
  alTexto: (fragmento: string) => void = () => {},
  cliente: Anthropic = clienteAnthropic(),
  signal?: AbortSignal,
  /** Respuesta fija ante un rechazo o una fuga, con el contacto de la facultad. */
  rechazo: string = RESPUESTA_RECHAZO,
): Promise<ResultadoChat> {
  const stream = cliente.messages.stream(pedido, signal ? { signal } : undefined);

  let acumulado = "";
  let emitidoLen = 0;
  let fugado = false;
  stream.on("text", (frag) => {
    if (fugado) return; // detectada la fuga: se descarta todo lo que siga
    acumulado += frag;
    if (hayFuga(acumulado)) {
      fugado = true;
      return;
    }
    // Emitir todo menos la cola: así un marcador que recién se arma queda sin
    // emitir. La marca de "sin dato" es más corta que la cola, así que siempre
    // se borra antes de llegar al estudiante y lo ya emitido no se corre.
    const visible = sinMarca(acumulado);
    const hasta = visible.length - COLA_FUGA;
    if (hasta > emitidoLen) {
      alTexto(visible.slice(emitidoLen, hasta));
      emitidoLen = hasta;
    }
  });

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

  const crudo = final.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  const limpio = quitarMarcaSinDato(crudo);
  let texto = limpio.texto;
  let sinDato = limpio.marcada || pareceSinDato(texto);

  let stopReason: string | null = final.stop_reason;
  if (final.stop_reason === "refusal") {
    // Puede haber llegado texto parcial antes del rechazo: se descarta y se manda la respuesta fija.
    texto = rechazo;
    sinDato = false;
    alTexto(`\n\n${rechazo}`);
  } else if (fugado || hayFuga(crudo)) {
    // El modelo intentó copiar las reglas: nada de eso se emitió. Se deriva a la SAE.
    texto = rechazo;
    sinDato = false;
    alTexto(`\n\n${rechazo}`);
    stopReason = "fuga";
  } else if (final.stop_reason === "max_tokens" && !texto.trim()) {
    texto = "No llegué a armar la respuesta. Probá preguntar de nuevo, más corto.";
    alTexto(texto);
  } else {
    // Soltar la cola retenida que quedó sin emitir (sin la marca ni el espacio que la precedía).
    const cola = sinMarca(acumulado).slice(emitidoLen);
    const salida = limpio.marcada ? cola.trimEnd() : cola;
    if (salida) alTexto(salida);
  }

  return { texto, uso, costoUsd: calcularCostoUsd(uso), stopReason, sinDato };
}
