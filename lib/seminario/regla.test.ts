import { describe, expect, it } from "vitest";
import { condicionMateria, leerRegla, REGLA_POR_DEFECTO, type EvaluacionRegla, type NotaRegla } from "./regla";

const P1: EvaluacionRegla = { id: "p1", tipo: "parcial", recupera_id: null };
const P2: EvaluacionRegla = { id: "p2", tipo: "parcial", recupera_id: null };
const R1: EvaluacionRegla = { id: "r1", tipo: "recuperatorio", recupera_id: "p1" };

const notas = (o: Record<string, number | "A">) =>
  new Map<string, NotaRegla>(
    Object.entries(o).map(([k, v]) => [k, v === "A" ? { valor: null, ausente: true } : { valor: v, ausente: false }]),
  );

describe("regla de aprobación del seminario", () => {
  const regla = REGLA_POR_DEFECTO; // mínima 6, todos, el recuperatorio reemplaza

  it("sin parciales definidos no hay condición", () => {
    expect(condicionMateria([], notas({}), regla).condicion).toBe("sin_evaluaciones");
  });

  it("todos los parciales con la mínima: aprobado, con el promedio como nota", () => {
    expect(condicionMateria([P1, P2], notas({ p1: 6, p2: 9 }), regla)).toEqual({ condicion: "aprobado", nota: 7.5 });
  });

  it("falta una nota: en curso", () => {
    expect(condicionMateria([P1, P2], notas({ p1: 8 }), regla).condicion).toBe("pendiente");
  });

  it("un parcial abajo de la mínima: desaprobado; ausente cuenta como 0", () => {
    expect(condicionMateria([P1, P2], notas({ p1: 5, p2: 10 }), regla).condicion).toBe("desaprobado");
    expect(condicionMateria([P1, P2], notas({ p1: "A", p2: 10 }), regla).condicion).toBe("desaprobado");
  });

  it("el recuperatorio reemplaza la nota del parcial que recupera", () => {
    expect(condicionMateria([P1, P2, R1], notas({ p1: 3, p2: 7, r1: 6 }), regla).condicion).toBe("aprobado");
    // Reemplaza aunque sea menor.
    expect(condicionMateria([P1, P2, R1], notas({ p1: 7, p2: 7, r1: 4 }), regla).condicion).toBe("desaprobado");
  });

  it("con 'mejor' vale la más alta entre parcial y recuperatorio", () => {
    const mejor = leerRegla({ nota_minima: 6, recuperatorio: "mejor" });
    expect(condicionMateria([P1, P2, R1], notas({ p1: 7, p2: 7, r1: 4 }), mejor).condicion).toBe("aprobado");
  });

  it("por promedio alcanza con que el promedio llegue a la mínima", () => {
    const prom = leerRegla({ nota_minima: 6, combinacion: "promedio" });
    expect(condicionMateria([P1, P2], notas({ p1: 4, p2: 8 }), prom).condicion).toBe("aprobado");
    expect(condicionMateria([P1, P2], notas({ p1: 4, p2: 7 }), prom).condicion).toBe("desaprobado");
  });

  it("una regla mal guardada vuelve a los valores por defecto", () => {
    expect(leerRegla({ nota_minima: 99, combinacion: "x" })).toEqual(REGLA_POR_DEFECTO);
    expect(leerRegla(null)).toEqual(REGLA_POR_DEFECTO);
  });
});
