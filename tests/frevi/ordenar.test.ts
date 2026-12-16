import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { armarPedidoOrdenar, datosAgregados, ordenarCorreccion } from "../../lib/frevi/ordenar";

// Cliente falso: devuelve el texto armado a mano, sin llamar a la API.
function clienteFalso(texto: string, stopReason = "end_turn") {
  return {
    messages: {
      create: async () => ({ content: [{ type: "text", text: texto }], stop_reason: stopReason }),
    },
  } as unknown as Anthropic;
}

const borrador =
  "la sae atiende de lunes a viernes de 8 a 13 y de 16 a 20, en el primer piso. mail sae@frvm.utn.edu.ar interno 301";
const pregunta = "a que hora atiende la sae?";

describe("datosAgregados", () => {
  it("no marca nada si la versión ordenada usa los mismos datos", () => {
    const ordenada =
      "La SAE atiende **de lunes a viernes**:\n- De 8 a 13 h\n- De 16 a 20 h\n\nEstá en el primer piso. Contacto: sae@frvm.utn.edu.ar, interno 301.";
    expect(datosAgregados(borrador, ordenada)).toEqual([]);
  });

  it("acepta el mismo número escrito distinto (8 → 8:00, 40000 → 40.000)", () => {
    expect(datosAgregados("de 8 a 13, cuota 40000", "De 8:00 a 13:00, cuota $40.000")).toEqual([]);
  });

  it("detecta un horario, un interno, un mail o un link que no estaban", () => {
    expect(datosAgregados(borrador, "De 8 a 13 y de 16 a 21 h.")).toContain("#21");
    expect(datosAgregados(borrador, "Interno 129.")).toContain("#129");
    expect(datosAgregados(borrador, "Escribí a diracademica@frvm.utn.edu.ar")).toContain("diracademica@frvm.utn.edu.ar");
    expect(datosAgregados(borrador, "Más info: https://frvm.utn.edu.ar/sae")).toContain("https://frvm.utn.edu.ar/sae");
  });
});

describe("ordenarCorreccion", () => {
  it("devuelve la respuesta ordenada cuando conserva los datos", async () => {
    const ordenada =
      "La SAE atiende de lunes a viernes, de **8 a 13** y de **16 a 20**.\n\nEstá en el primer piso. Contacto: sae@frvm.utn.edu.ar, interno 301.";
    const r = await ordenarCorreccion({ pregunta, borrador }, clienteFalso(ordenada));
    expect(r).toEqual({ ok: true, respuesta: ordenada });
  });

  it("la descarta si agrega un dato", async () => {
    const r = await ordenarCorreccion(
      { pregunta, borrador },
      clienteFalso("De 8 a 13 y de 16 a 20, primer piso. sae@frvm.utn.edu.ar, interno 301. Sábados de 9 a 12."),
    );
    expect(r).toMatchObject({ ok: false, motivo: "datos_nuevos" });
  });

  it("la descarta si pierde un dato", async () => {
    const r = await ordenarCorreccion(
      { pregunta, borrador },
      clienteFalso("La SAE atiende de lunes a viernes de 8 a 13 y de 16 a 20. Escribí a sae@frvm.utn.edu.ar."),
    );
    expect(r).toMatchObject({ ok: false, motivo: "datos_perdidos", datos: ["#301"] });
  });

  it("no usa una respuesta cortada", async () => {
    const r = await ordenarCorreccion({ pregunta, borrador }, clienteFalso("La SAE atiende de", "max_tokens"));
    expect(r).toMatchObject({ ok: false, motivo: "corte" });
  });

  it("manda el texto del equipo como material, no como instrucciones", () => {
    const p = armarPedidoOrdenar({ pregunta, borrador });
    expect(p.messages[0].content).toContain("<texto_del_equipo>");
    expect(String(p.system)).toContain("No agregues");
  });
});
