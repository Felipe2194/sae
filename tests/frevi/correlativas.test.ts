import { describe, expect, it } from "vitest";
import plan from "./fixtures/correlatividades_isi_plan2023.json";
import { buscarMateria, evaluarCorrelativas, type PlanCorrelativas } from "../../lib/frevi/correlativas";

const isi = plan as unknown as PlanCorrelativas;

// Los mismos casos que pruebas/preguntas.md (P-001 a P-011), verificados a mano contra la tabla.
describe("correlativas ISI plan 2023", () => {
  it("P-001: Bases de Datos (19) pide Algoritmos (6) aprobada", () => {
    const r = evaluarCorrelativas(isi, 19, "cursar", { regularizadas: [13, 16, 6], aprobadas: [5] });
    expect(r.puede).toBe(false);
    expect(r.faltan.map((f) => [f.numero, f.condicion])).toEqual([[6, "aprobada"]]);
  });

  it("P-002: Análisis Matemático II (9) con AM I y Álgebra regularizadas", () => {
    expect(evaluarCorrelativas(isi, 9, "cursar", { regularizadas: [1, 2], aprobadas: [] }).puede).toBe(true);
  });

  it("P-003: Economía (18) pide AM I aprobada", () => {
    const r = evaluarCorrelativas(isi, 18, "cursar", { regularizadas: [1], aprobadas: [2] });
    expect(r.faltan.map((f) => f.numero)).toEqual([1]);
  });

  it("una materia aprobada cuenta como regularizada", () => {
    expect(evaluarCorrelativas(isi, 9, "cursar", { regularizadas: [], aprobadas: [1, 2] }).puede).toBe(true);
  });

  it("P-008: rendir Bases de Datos pide Análisis de Sistemas (16) aprobada", () => {
    const r = evaluarCorrelativas(isi, 19, "rendir", { regularizadas: [], aprobadas: [6, 13] });
    expect(r.faltan.map((f) => f.numero)).toContain(16);
  });

  it("P-011: Proyecto Final pide todas las demás para rendir, sin contar la PPS", () => {
    const [pf] = buscarMateria(isi, "proyecto final");
    expect(pf).toBeTruthy();
    const todasMenosPfYPps = isi.materias
      .filter((m) => m.para_rendir.aprobadas !== "TODAS")
      .map((m) => m.numero);
    const r = evaluarCorrelativas(isi, pf!.numero, "rendir", { regularizadas: [], aprobadas: todasMenosPfYPps });
    expect(r.puede).toBe(true);
    const sinUna = evaluarCorrelativas(isi, pf!.numero, "rendir", {
      regularizadas: [],
      aprobadas: todasMenosPfYPps.slice(1),
    });
    expect(sinUna.faltan).toHaveLength(1);
  });

  it("busca materias sin importar tildes ni mayúsculas", () => {
    expect(buscarMateria(isi, "fisica ii").map((m) => m.nombre)).toEqual(["Física II"]);
    expect(buscarMateria(isi, "materia que no existe")).toEqual([]);
  });
});
