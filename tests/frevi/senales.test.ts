import { describe, expect, it } from "vitest";
import {
  MARCA_SIN_DATO,
  pareceSinDato,
  parecido,
  quitarMarcaSinDato,
  reformulaA,
  UMBRAL_PARECIDO,
} from "../../lib/frevi/senales";

describe("marca de sin dato", () => {
  it("se borra del texto y avisa que estaba", () => {
    const r = quitarMarcaSinDato(`No tengo las fechas de 2027. Escribile a la SAE.\n${MARCA_SIN_DATO}`);
    expect(r.marcada).toBe(true);
    expect(r.texto).toBe("No tengo las fechas de 2027. Escribile a la SAE.");
  });

  it("acepta la marca en minúsculas o con espacios", () => {
    expect(quitarMarcaSinDato("Hola [[ sin_dato ]]").marcada).toBe(true);
    expect(quitarMarcaSinDato("Hola [[sin dato]]").texto).toBe("Hola");
  });

  it("sin marca no cambia nada", () => {
    expect(quitarMarcaSinDato("Las mesas son en febrero.")).toEqual({ texto: "Las mesas son en febrero.", marcada: false });
  });

  it("las frases de respaldo detectan cuando dice que no tiene el dato", () => {
    expect(pareceSinDato("No tengo esa información, escribile a la SAE.")).toBe(true);
    expect(pareceSinDato("Ese dato no está en la base que tengo.")).toBe(true);
    expect(pareceSinDato("La inscripción a becas cierra el 15 de marzo.")).toBe(false);
  });
});

describe("parecido entre preguntas", () => {
  it("la misma pregunta con otras palabras se parece", () => {
    expect(parecido("cuando cierra la inscripcion a becas", "fecha de cierre de inscripciones de becas?")).toBeGreaterThanOrEqual(
      UMBRAL_PARECIDO,
    );
  });

  it("preguntas de otro tema no se parecen", () => {
    expect(parecido("cuando cierra la inscripcion a becas", "que correlativas tiene analisis 2")).toBeLessThan(UMBRAL_PARECIDO);
  });

  it("si los números cambian, son preguntas distintas", () => {
    expect(parecido("materias de 2 año de sistemas", "materias de 3 año de sistemas")).toBe(0);
  });

  it("no le importan los saludos ni las tildes", () => {
    expect(parecido("hola, ¿cuándo son las mesas de examen?", "cuando son las mesas de examen")).toBe(1);
  });
});

describe("reformulación", () => {
  const ahora = new Date("2026-12-17T12:00:00Z");
  const anterior = {
    id: "r1",
    origen: "modelo",
    creadoEl: new Date("2026-12-17T11:58:00Z"),
    pregunta: "cuando cierra la inscripcion a becas",
  };

  it("cuenta si pregunta lo mismo a los pocos minutos", () => {
    expect(reformulaA("hasta que fecha me puedo inscribir a las becas", anterior, null, ahora)).toBe("r1");
  });

  it("no cuenta pasada la ventana", () => {
    expect(reformulaA("fecha de inscripcion a becas", { ...anterior, creadoEl: new Date("2026-12-17T11:40:00Z") }, null, ahora)).toBeNull();
  });

  it("no cuenta si la respuesta anterior fue un saludo o un límite", () => {
    expect(reformulaA("fecha de inscripcion a becas", { ...anterior, origen: "fijo" }, null, ahora)).toBeNull();
  });

  it("no cuenta si la pregunta nueva es un saludo o un intento de inyección", () => {
    expect(reformulaA("inscripcion becas", anterior, "inyeccion", ahora)).toBeNull();
  });

  it("la pregunta repetida tal cual sí cuenta", () => {
    expect(reformulaA("cuando cierra la inscripcion a becas", anterior, "repetida", ahora)).toBe("r1");
  });

  it("una pregunta de otro tema no cuenta", () => {
    expect(reformulaA("y las correlativas de analisis 2?", anterior, null, ahora)).toBeNull();
  });
});
