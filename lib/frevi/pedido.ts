// Arma el pedido a la API de Claude: instrucciones + base como bloque fijo cacheado,
// la fecha de hoy después del punto de caché, y la conversación al final.

import type Anthropic from "@anthropic-ai/sdk";
import { enmascararDatosPersonales } from "./privacidad";
import { ESFUERZO_FREVI, MAX_MENSAJES_HISTORIAL, MAX_TOKENS_FREVI, MODELO_FREVI, type Esfuerzo } from "./modelo";

export interface MensajeHistorial {
  rol: "estudiante" | "frevi";
  contenido: string;
}

export interface DatosPedido {
  instrucciones: string;
  baseMd: string;
  historial: MensajeHistorial[];
  pregunta: string;
  /** Fecha de hoy, AAAA-MM-DD, en hora de Argentina. */
  hoy: string;
  esfuerzo?: Esfuerzo;
  modelo?: string;
}

export function fechaHoyArgentina(ahora = new Date()): string {
  // en-CA da el formato AAAA-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(ahora);
}

export function armarPedido(d: DatosPedido): Anthropic.MessageCreateParamsNonStreaming {
  const historial = d.historial.slice(-MAX_MENSAJES_HISTORIAL);
  // La conversación tiene que empezar con un mensaje del estudiante.
  while (historial.length && historial[0].rol !== "estudiante") historial.shift();

  const messages: Anthropic.MessageParam[] = historial.map((m) => ({
    role: m.rol === "estudiante" ? "user" : "assistant",
    content: m.rol === "estudiante" ? enmascararDatosPersonales(m.contenido) : m.contenido,
  }));
  messages.push({ role: "user", content: enmascararDatosPersonales(d.pregunta) });

  return {
    model: d.modelo ?? MODELO_FREVI,
    max_tokens: MAX_TOKENS_FREVI,
    output_config: { effort: d.esfuerzo ?? ESFUERZO_FREVI },
    system: [
      { type: "text", text: d.instrucciones.trim() },
      // Punto de caché: todo lo de arriba (instrucciones + base) se cobra a una
      // décima parte mientras no cambie y las consultas lleguen a menos de 5 minutos.
      { type: "text", text: d.baseMd, cache_control: { type: "ephemeral" } },
      // Va después del punto de caché para no romperlo cada día.
      {
        type: "text",
        text: `Fecha de hoy: ${d.hoy} (hora de Argentina). Los datos personales que escriba el estudiante llegan reemplazados por marcas como [DNI oculto].`,
      },
    ],
    // Caché automático del resto de la conversación (sirve en charlas de varios mensajes).
    cache_control: { type: "ephemeral" },
    messages,
  };
}

/** Respuesta fija cuando el modelo se niega a contestar (stop_reason "refusal"). */
export const RESPUESTA_RECHAZO =
  "No puedo ayudarte con eso. Si tenés una consulta sobre la facultad, escribile a la SAE: sae@frvm.utn.edu.ar o al (353) 453-7500, interno 301.";
