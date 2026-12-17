import { describe, expect, it } from "vitest";
import {
  coordenadasValidas,
  dentroDelRadio,
  distanciaMetros,
  formatearCodigo,
  generarCodigo,
  normalizarCodigo,
} from "./asistencia";

describe("códigos de asistencia", () => {
  it("genera palabra + 3 cifras", () => {
    for (let i = 0; i < 50; i++) expect(generarCodigo()).toMatch(/^[A-Z]+\d{3}$/);
    expect(generarCodigo(() => 0)).toBe("TIGRE100");
    expect(generarCodigo(() => 0.9999)).toBe("LLAVE999");
  });

  it("normaliza lo que escribe el estudiante", () => {
    expect(normalizarCodigo("tigre 482")).toBe("TIGRE482");
    expect(normalizarCodigo(" Tigre-482 ")).toBe("TIGRE482");
    expect(normalizarCodigo("límón 101")).toBe("LIMON101");
  });

  it("lo separa para dictarlo", () => {
    expect(formatearCodigo("TIGRE482")).toBe("TIGRE 482");
  });
});

describe("ubicación", () => {
  it("calcula distancias razonables", () => {
    expect(distanciaMetros(-32.41, -63.24, -32.41, -63.24)).toBe(0);
    // ~0.001° de latitud ≈ 111 m
    const d = distanciaMetros(-32.41, -63.24, -32.411, -63.24);
    expect(d).toBeGreaterThan(105);
    expect(d).toBeLessThan(117);
  });

  it("descuenta la precisión del GPS con tope", () => {
    expect(dentroDelRadio(180, null, 200)).toBe(true);
    expect(dentroDelRadio(250, 60, 200)).toBe(true);
    expect(dentroDelRadio(350, 60, 200)).toBe(false);
    // Un margen de 3 km no hace entrar a alguien a 1 km.
    expect(dentroDelRadio(1000, 3000, 200)).toBe(false);
    expect(dentroDelRadio(300, 3000, 200)).toBe(true);
  });

  it("rechaza coordenadas inválidas", () => {
    expect(coordenadasValidas(-32.4, -63.2)).toBe(true);
    expect(coordenadasValidas(null, -63.2)).toBe(false);
    expect(coordenadasValidas(NaN, 0)).toBe(false);
    expect(coordenadasValidas(95, 0)).toBe(false);
  });
});
