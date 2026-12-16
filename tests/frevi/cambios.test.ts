import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { aplicarEdiciones, armarPedidoCambio, pedirPropuesta, validarNuevaFaq, type BaseEditable } from "../../lib/frevi/cambios";

const base: BaseEditable = {
  documentos: [
    {
      id: "d1",
      slug: "vida_estudiantil",
      titulo: "Vida estudiantil",
      sinAprobar: false,
      contenido: [
        "## Deportes y recreación (SAE)",
        "| Deporte | Días y horario | Lugar |",
        "|---|---|---|",
        "| Fútbol masculino | Lunes 20 h y miércoles 21 h | Parque Pereyra |",
        "| Fútbol femenino | Martes 15:30 h y jueves 22 h | Parque Pereyra, cancha de fútbol 5 |",
      ].join("\n"),
    },
  ],
  faqs: [{ id: "f1", tema: "otro", pregunta: "¿Dónde entrena fútbol masculino?", respuesta: "En el Parque Pereyra, lunes 20 h y miércoles 21 h." }],
};
const pedido = "Hay que cambiar los horarios de futbol masculino: ahora los martes de 8 a 9 en el club Ameghino";

describe("aplicarEdiciones", () => {
  it("cambia la fila de la tabla y la pregunta frecuente, con el mismo formato", () => {
    const r = aplicarEdiciones(base, pedido, [
      {
        tipo: "documento",
        donde: "vida_estudiantil",
        buscar: "| Fútbol masculino | Lunes 20 h y miércoles 21 h | Parque Pereyra |",
        reemplazar: "| Fútbol masculino | Martes de 8 a 9 h | Club Ameghino |",
      },
      { tipo: "faq", donde: "f1", buscar: "En el Parque Pereyra, lunes 20 h y miércoles 21 h.", reemplazar: "En el club Ameghino, los martes de 8 a 9 h." },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.aplicadas[0].contenidoNuevo).toContain("| Fútbol masculino | Martes de 8 a 9 h | Club Ameghino |");
    expect(r.aplicadas[0].contenidoNuevo).toContain("| Fútbol femenino | Martes 15:30 h"); // el resto queda igual
    expect(r.aplicadas[1].contenidoNuevo).toBe("En el club Ameghino, los martes de 8 a 9 h.");
  });

  it("encadena dos ediciones sobre el mismo archivo", () => {
    const r = aplicarEdiciones(base, pedido, [
      { tipo: "documento", donde: "vida_estudiantil", buscar: "Lunes 20 h y miércoles 21 h", reemplazar: "Martes de 8 a 9 h" },
      { tipo: "documento", donde: "vida_estudiantil", buscar: "| Martes de 8 a 9 h | Parque Pereyra |", reemplazar: "| Martes de 8 a 9 h | Club Ameghino |" },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.aplicadas).toHaveLength(2);
    for (const a of r.aplicadas) expect(a.contenidoNuevo).toContain("| Martes de 8 a 9 h | Club Ameghino |");
  });

  it("rechaza un texto que no está o que aparece más de una vez", () => {
    expect(aplicarEdiciones(base, pedido, [{ tipo: "documento", donde: "vida_estudiantil", buscar: "Básquet", reemplazar: "x" }])).toMatchObject({ ok: false });
    expect(aplicarEdiciones(base, pedido, [{ tipo: "documento", donde: "vida_estudiantil", buscar: "Parque Pereyra", reemplazar: "Club Ameghino" }])).toMatchObject({
      ok: false,
      error: expect.stringContaining("2 veces"),
    });
  });

  it("rechaza un dato que no está en el pedido", () => {
    const r = aplicarEdiciones(base, pedido, [
      { tipo: "documento", donde: "vida_estudiantil", buscar: "Lunes 20 h y miércoles 21 h", reemplazar: "Martes de 8 a 9 h y jueves de 18 a 19 h" },
    ]);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("#18") });
  });

  it("rechaza un lugar de la base que no existe", () => {
    expect(aplicarEdiciones(base, pedido, [{ tipo: "documento", donde: "inventado", buscar: "a", reemplazar: "b" }])).toMatchObject({ ok: false });
  });
});

describe("validarNuevaFaq", () => {
  it("acepta datos del pedido y rechaza inventados", () => {
    expect(validarNuevaFaq(pedido, { tema: "otro", pregunta: "¿Cuándo entrena fútbol masculino?", respuesta: "Martes de 8 a 9 en el club Ameghino." })).toBeNull();
    expect(validarNuevaFaq(pedido, { tema: "otro", pregunta: "¿Cuándo?", respuesta: "Martes de 8 a 9, interno 301." })).toContain("#301");
  });
});

describe("pedirPropuesta", () => {
  it("lee el JSON de la respuesta", async () => {
    const json = { resumen: "Cambia el horario", ediciones: [], nueva_faq: null, falta: "¿Es fútbol 5 u 11?" };
    const cliente = {
      messages: { create: async () => ({ content: [{ type: "text", text: JSON.stringify(json) }], stop_reason: "end_turn" }) },
    } as unknown as Anthropic;
    expect(await pedirPropuesta(base, pedido, cliente)).toEqual({ resumen: "Cambia el horario", ediciones: [], nuevaFaq: null, falta: "¿Es fútbol 5 u 11?" });
  });

  it("manda la base con slug e id, y el pedido aparte", () => {
    const p = armarPedidoCambio(base, pedido);
    const sistema = JSON.stringify(p.system);
    expect(sistema).toContain('slug=\\"vida_estudiantil\\"');
    expect(sistema).toContain('id=\\"f1\\"');
    expect(JSON.stringify(p.messages)).toContain("<pedido_del_equipo>");
  });
});
