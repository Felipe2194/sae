import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { responderFrevi } from "../../lib/frevi/chat";
import { RESPUESTA_RECHAZO } from "../../lib/frevi/pedido";

// Cliente falso: no llama a la API, devuelve un mensaje armado a mano.
function clienteFalso(fragmentos: string[], stopReason: string) {
  return {
    messages: {
      stream: () => {
        let alTexto: (t: string) => void = () => {};
        return {
          on(_evento: "text", fn: (t: string) => void) {
            alTexto = fn;
            return this;
          },
          async finalMessage() {
            fragmentos.forEach((f) => alTexto(f));
            return {
              content: [{ type: "text", text: fragmentos.join("") }],
              stop_reason: stopReason,
              usage: { input_tokens: 30, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 15000 },
            };
          },
        };
      },
    },
  } as unknown as Anthropic;
}

const pedido = { model: "claude-haiku-5-5", max_tokens: 100, messages: [] } as Anthropic.MessageCreateParamsNonStreaming;

describe("responderFrevi", () => {
  it("pasa el texto a medida que llega y calcula el costo", async () => {
    const llegado: string[] = [];
    const r = await responderFrevi(pedido, (t) => llegado.push(t), clienteFalso(["Ho", "la"], "end_turn"));
    expect(llegado.join("")).toBe("Hola");
    expect(r.texto).toBe("Hola");
    expect(r.costoUsd).toBeCloseTo((30 * 0.1 + 15000 * 0.01 + 200 * 0.5) / 1e6, 8);
  });

  it("si el modelo se niega, contesta con la derivación fija a la SAE", async () => {
    const r = await responderFrevi(pedido, () => {}, clienteFalso(["…"], "refusal"));
    expect(r.texto).toBe(RESPUESTA_RECHAZO);
    expect(r.stopReason).toBe("refusal");
  });
});
