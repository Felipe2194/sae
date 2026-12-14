import { describe, expect, it } from "vitest";
import { armarPedido, fechaHoyArgentina } from "../../lib/frevi/pedido";
import { armarBaseMd } from "../../lib/frevi/base";
import { MAX_MENSAJES_HISTORIAL } from "../../lib/frevi/modelo";

const base = armarBaseMd(
  [
    { slug: "b", titulo: "B", estado: "borrador", contenido_md: "# B" },
    { slug: "a", titulo: "A", estado: "revisado", contenido_md: "# A" },
  ],
  [{ tema: "x", pregunta: "¿Algo?", variantes: [], respuesta_md: "Sí.", fuente: "F", pendiente: null, estado: "borrador" }],
);

describe("armarPedido", () => {
  const pedido = armarPedido({
    instrucciones: "Sos Frevi.",
    baseMd: base,
    historial: [],
    pregunta: "mi dni es 38123456, puedo rendir?",
    hoy: "2026-12-14",
  });

  it("pone el punto de caché en la base y la fecha después", () => {
    const system = pedido.system as { text: string; cache_control?: unknown }[];
    expect(system).toHaveLength(3);
    expect(system[0].cache_control).toBeUndefined();
    expect(system[1].cache_control).toEqual({ type: "ephemeral" });
    expect(system[1].text).toBe(base);
    expect(system[2].cache_control).toBeUndefined();
    expect(system[2].text).toContain("2026-12-14");
  });

  it("no manda temperature ni thinking, y usa esfuerzo bajo por defecto", () => {
    expect(pedido).not.toHaveProperty("temperature");
    expect(pedido).not.toHaveProperty("thinking");
    expect(pedido.output_config).toEqual({ effort: "low" });
    expect(pedido.model).toBe("claude-haiku-5-5");
  });

  it("tapa datos personales antes de mandar la pregunta", () => {
    const ultimo = pedido.messages.at(-1)!;
    expect(ultimo.role).toBe("user");
    expect(ultimo.content).toBe("mi dni es [DNI oculto], puedo rendir?");
  });

  it("recorta el historial y siempre arranca con un mensaje del estudiante", () => {
    const historial = Array.from({ length: 15 }, (_, i) => ({
      rol: (i % 2 === 0 ? "estudiante" : "frevi") as "estudiante" | "frevi",
      contenido: `m${i}`,
    }));
    const p = armarPedido({ instrucciones: "x", baseMd: base, historial, pregunta: "otra", hoy: "2026-12-14" });
    expect(p.messages.length).toBeLessThanOrEqual(MAX_MENSAJES_HISTORIAL + 1);
    expect(p.messages[0].role).toBe("user");
    expect(p.messages.at(-1)!.content).toBe("otra");
  });
});

describe("armarBaseMd", () => {
  it("es determinista: mismo contenido en otro orden da el mismo texto (para el caché)", () => {
    const otra = armarBaseMd(
      [
        { slug: "a", titulo: "A", estado: "revisado", contenido_md: "# A" },
        { slug: "b", titulo: "B", estado: "borrador", contenido_md: "# B" },
      ],
      [{ tema: "x", pregunta: "¿Algo?", variantes: [], respuesta_md: "Sí.", fuente: "F", pendiente: null, estado: "borrador" }],
    );
    expect(otra).toBe(base);
    expect(base.indexOf('archivo="a.md"')).toBeLessThan(base.indexOf('archivo="b.md"'));
  });
});

describe("fechaHoyArgentina", () => {
  it("usa la hora de Argentina", () => {
    // 02:00 UTC del 15/12 son las 23:00 del 14/12 en Argentina.
    expect(fechaHoyArgentina(new Date("2026-12-15T02:00:00Z"))).toBe("2026-12-14");
  });
});
