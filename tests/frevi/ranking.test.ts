import { describe, expect, it } from "vitest";
import { agruparPreguntas, armarRanking, limpiarVariante, type FichaExistente, type FilaClave } from "../../lib/frevi/ranking";

const fila = (clave: string, veces: number, extra: Partial<FilaClave> = {}): FilaClave => ({
  clave,
  pregunta: clave,
  veces,
  sinDato: 0,
  mal: 0,
  porFaq: 0,
  ...extra,
});

describe("agrupar preguntas de la semana", () => {
  it("junta las parecidas y suma sus números", () => {
    const g = agruparPreguntas([
      fila("cuando cierra la inscripcion a becas", 5, { sinDato: 2 }),
      fila("hasta cuando me puedo inscribir a las becas", 3, { mal: 1 }),
      fila("que correlativas tiene analisis matematico", 4),
    ]);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ clave: "cuando cierra la inscripcion a becas", veces: 8, sinDato: 2, mal: 1 });
    expect(g[0].formas.map((f) => f.veces)).toEqual([5, 3]);
    expect(g[1].veces).toBe(4);
  });

  it("no junta preguntas con números distintos", () => {
    const g = agruparPreguntas([fila("materias de 2 año", 2), fila("materias de 3 año", 2)]);
    expect(g).toHaveLength(2);
  });

  it("ordena por cantidad", () => {
    const g = agruparPreguntas([fila("horario de la biblioteca", 1), fila("donde queda la secretaria de becas", 9)]);
    expect(g[0].clave).toBe("donde queda la secretaria de becas");
  });
});

describe("ranking con fichas", () => {
  const ficha: FichaExistente = {
    id: "f1",
    tema: "becas",
    pregunta: "¿Cuándo cierra la inscripción a becas?",
    estado: "aprobada",
    variantes: ["fecha de cierre de becas"],
    variantesPropuestas: [],
  };

  it("encuentra la ficha y propone solo las formas que no tiene", () => {
    const [g] = armarRanking(
      [
        fila("cuando cierra la inscripcion a becas", 5),
        fila("fecha de cierre de becas", 2),
        fila("hasta cuando me puedo inscribir a las becas", 3, { pregunta: "hasta cuándo me puedo inscribir a las becas?" }),
      ],
      [ficha],
    );
    expect(g.ficha?.id).toBe("f1");
    expect(g.formasNuevas).toEqual(["hasta cuándo me puedo inscribir a las becas?"]);
  });

  it("sin ficha no propone variantes", () => {
    const [g] = armarRanking([fila("horario de la biblioteca", 3)], [ficha]);
    expect(g.ficha).toBeNull();
    expect(g.formasNuevas).toEqual([]);
  });

  it("corta en el límite", () => {
    const filas = Array.from({ length: 30 }, (_, i) => fila(`pregunta numero ${i}`, 30 - i));
    expect(armarRanking(filas, [], 15)).toHaveLength(15);
  });

  it("limpia las variantes para la base de Frevi", () => {
    expect(limpiarVariante("  cuándo cierra,\n la inscripción  ")).toBe("cuándo cierra la inscripción");
  });
});
