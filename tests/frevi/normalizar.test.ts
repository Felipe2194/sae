import { describe, expect, it } from "vitest";
import {
  armarVocabulario,
  claveComparacion,
  normalizarPregunta,
  separarPegadas,
} from "../../lib/frevi/normalizar";

describe("normalizarPregunta", () => {
  it("baja el texto gritado y respeta las siglas", () => {
    expect(normalizarPregunta("CUANDO CIERRA LA INSCRIPCION A LAS BECAS DE LA UTN")).toBe(
      "Cuando cierra la inscripcion a las becas de la UTN",
    );
  });

  it("no toca un texto con mayúsculas normales", () => {
    expect(normalizarPregunta("¿Qué necesito para rendir Física II en la UTN?")).toBe(
      "¿Qué necesito para rendir Física II en la UTN?",
    );
  });

  it("junta espacios, saca letras y signos repetidos", () => {
    expect(normalizarPregunta("  holaaaa   ,  cuando   son las mesas???  ")).toBe("holaa, cuando son las mesas?");
    expect(normalizarPregunta("que pasa si no llego....")).toBe("que pasa si no llego...");
  });

  it("no rompe mails ni links", () => {
    const t = "le escribo a sae@frvm.utn.edu.ar o miro www.frvm.utn.edu.ar";
    expect(normalizarPregunta(t)).toBe(t);
  });

  it("saca caracteres invisibles", () => {
    expect(normalizarPregunta("beca​ de\u0000 ayuda")).toBe("beca de ayuda");
  });

  it("separa palabras pegadas usando el vocabulario de la base", () => {
    const vocab = armarVocabulario("correlativas para rendir analisis matematico");
    expect(normalizarPregunta("quecorrelativasnecesitopararendir", vocab)).toContain("correlativas");
  });
});

describe("separarPegadas", () => {
  const vocab = armarVocabulario("correlativas rendir becas inscripcion");
  it("no toca palabras cortas ni conocidas", () => {
    expect(separarPegadas("rendir", vocab)).toBe("rendir");
    expect(separarPegadas("correlativas", vocab)).toBe("correlativas");
  });
  it("separa cuando todas las partes son palabras", () => {
    expect(separarPegadas("cuandocierranlasbecas", armarVocabulario("cuando cierran las becas"))).toBe(
      "cuando cierran las becas",
    );
  });
  it("deja igual lo que no puede separar con sentido", () => {
    expect(separarPegadas("xqzwvyrtplmn", vocab)).toBe("xqzwvyrtplmn");
  });
});

describe("claveComparacion", () => {
  it("ignora mayúsculas, tildes, signos y muletillas", () => {
    expect(claveComparacion("Hola, ¿Cuándo son las MESAS de febrero? Gracias")).toBe(
      claveComparacion("cuando son las mesas de febrero"),
    );
  });
});

describe("normalizarPregunta (bordes)", () => {
  it("acorta letras repetidas aunque la palabra termine en punto", () => {
    expect(normalizarPregunta("no llegoooo.")).toBe("no llegoo.");
  });
});
