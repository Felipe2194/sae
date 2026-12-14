import { describe, expect, it } from "vitest";
import { leerDocumento, leerFaq, leerInstrucciones, leerPruebas } from "../../lib/frevi/archivos";

describe("leerFaq", () => {
  const texto = `---
tema: finales e inscripciones
estado: borrador
relevado: 2026-12-14
---
# Finales e inscripciones

## ¿Hasta cuándo me bajo de un final?
Variantes: anular la inscripción, bajarme de un final
Respuesta: Hasta 48 horas hábiles antes.
Fuente: Calendario Académico · relevado 2026-12-14
Estado: BORRADOR · Aprobada por: —

## ¿Qué es la beca BASE?
Variantes: beca base
Respuesta:
Fuente: —
Estado: BORRADOR · Aprobada por: —
PENDIENTE: que la SAE diga qué es.
`;
  const faqs = leerFaq(texto);

  it("lee preguntas, variantes, respuesta y fuente", () => {
    expect(faqs).toHaveLength(2);
    expect(faqs[0]).toMatchObject({
      tema: "finales e inscripciones",
      pregunta: "¿Hasta cuándo me bajo de un final?",
      variantes: ["anular la inscripción", "bajarme de un final"],
      respuesta_md: "Hasta 48 horas hábiles antes.",
      estado: "borrador",
      pendiente: null,
    });
  });

  it("marca como pendiente la que no tiene respuesta", () => {
    expect(faqs[1].estado).toBe("pendiente");
    expect(faqs[1].pendiente).toBe("que la SAE diga qué es.");
  });
});

describe("leerPruebas", () => {
  it("lee bloques ### P-xxx", () => {
    const p = leerPruebas(`# Set\n\n### P-001 · correlativas · cursar\nPregunta: ¿puedo?\nDebe decir: que no.\nNo debe: decir que sí.\n\n### Otra cosa\n`);
    expect(p).toEqual([
      { codigo: "P-001", tema: "correlativas", subtema: "cursar", pregunta: "¿puedo?", debe_decir: "que no.", no_debe: "decir que sí." },
    ]);
  });
});

describe("leerInstrucciones y leerDocumento", () => {
  it("toma el texto debajo de la primera línea ---", () => {
    expect(leerInstrucciones("# Guía\nnotas\n---\nSos Frevi.\n")).toBe("Sos Frevi.");
  });
  it("saca el título y el tema del documento", () => {
    const d = leerDocumento("calendario_academico_2026-27.md", "# Calendario 2026/27\n\ntexto");
    expect(d).toMatchObject({ slug: "calendario_academico_2026-27", titulo: "Calendario 2026/27", tema: "calendario academico" });
  });
});
