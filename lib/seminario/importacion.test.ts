import { describe, expect, it } from "vitest";
import {
  armarFilasSeminario,
  detectarColumnasSeminario,
  leerNota,
  sanearFilasSeminario,
  type EvaluacionImportable,
} from "./importacion";

const EVS: EvaluacionImportable[] = [
  { id: "m1", materia: "Matemática", nombre: "Parcial 1" },
  { id: "m2", materia: "Matemática", nombre: "Parcial 2" },
  { id: "mr", materia: "Matemática", nombre: "Recuperatorio 1" },
  { id: "f1", materia: "Física", nombre: "Parcial 1" },
  { id: "o1", materia: "Orientación Universitaria", nombre: "Parcial 1" },
];

describe("importación del seminario", () => {
  it("detecta datos y columnas de notas por el encabezado", () => {
    const enc = ["Apellido y Nombre", "DNI", "Mail", "Comisión", "Mat P1", "Matemática 2do parcial", "MAT Recup", "Física - Parcial 1", "OU P1"];
    const m = detectarColumnasSeminario(enc, EVS);
    expect(m.campos.apellido_nombre).toBe(0);
    expect(m.campos.dni).toBe(1);
    expect(m.campos.email).toBe(2);
    expect(m.campos.comision).toBe(3);
    expect(m.notas).toEqual({ m1: 4, m2: 5, mr: 6, f1: 7, o1: 8 });
  });

  it("lee notas con coma, ausentes y vacías; avisa las inválidas", () => {
    expect(leerNota("7,5")).toEqual({ valor: 7.5, ausente: false });
    expect(leerNota(8)).toEqual({ valor: 8, ausente: false });
    expect(leerNota("Aus")).toEqual({ valor: null, ausente: true });
    expect(leerNota("")).toBeNull();
    expect(leerNota("-")).toBeNull();
    expect(leerNota("11")).toBe("invalida");
    expect(leerNota("aprobó")).toBe("invalida");
  });

  it("arma filas: separa apellido y nombre, saltea sin DNI y repetidos", () => {
    const filas = [
      ["Planilla seminario 2026"],
      ["Apellido y nombre", "DNI", "Mat P1", "Autogestión"],
      ["Pérez, Lucía", "40.123.456", "6", "sí"],
      ["Gómez, Juan", "", "7", ""],
      ["Pérez, Lucía", 40123456, "9", ""],
      ["Ruiz, Ana", 41000111, "doce", "no"],
    ];
    const enc = 1;
    const m = detectarColumnasSeminario(filas[enc], EVS);
    const r = armarFilasSeminario(filas, enc, m, EVS);
    expect(r.filas.map((f) => [f.apellido, f.nombre, f.dni, f.autogestion])).toEqual([
      ["Pérez", "Lucía", "40123456", true],
      ["Ruiz", "Ana", "41000111", false],
    ]);
    expect(r.filas[0].notas).toEqual({ m1: { valor: 6, ausente: false } });
    expect(r.sinDni).toBe(1);
    expect(r.repetidas).toBe(1);
    expect(r.notasInvalidas).toEqual([{ fila: 6, columna: "Matemática · Parcial 1", valor: "doce" }]);
  });

  it("el servidor descarta lo que no cierra", () => {
    const ok = sanearFilasSeminario(
      [
        { dni: "40123456", apellido: "Pérez", notas: { m1: { valor: 7 }, x: { valor: 3 }, m2: { valor: 50 } } },
        { dni: "12", apellido: "Mal" },
        { dni: "40123456", apellido: "Repetido" },
      ],
      new Set(["m1", "m2"]),
    );
    expect(ok).toHaveLength(1);
    expect(ok![0].notas).toEqual({ m1: { valor: 7, ausente: false } });
    expect(sanearFilasSeminario("x", new Set())).toBeNull();
  });
});
