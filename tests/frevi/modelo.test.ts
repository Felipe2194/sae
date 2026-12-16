import { describe, expect, it } from "vitest";
import { calcularCostoUsd } from "../../lib/frevi/modelo";

describe("calcularCostoUsd (Haiku 5.5)", () => {
  it("cobra la lectura de caché a una décima parte", () => {
    // 20.000 tokens de base leídos del caché + 50 nuevos + 400 de salida
    const usd = calcularCostoUsd({
      input_tokens: 50,
      cache_read_input_tokens: 20_000,
      cache_creation_input_tokens: 0,
      output_tokens: 400,
    });
    expect(usd).toBeCloseTo((50 * 0.1 + 20_000 * 0.01 + 400 * 0.5) / 1e6, 8);
  });

  it("la primera consulta paga la escritura del caché", () => {
    const usd = calcularCostoUsd({ input_tokens: 50, cache_creation_input_tokens: 20_000, output_tokens: 400 });
    expect(usd).toBeCloseTo((50 * 0.1 + 20_000 * 0.125 + 400 * 0.5) / 1e6, 8);
  });

  it("arriba de 100.000 tokens de entrada usa la tarifa más cara", () => {
    const usd = calcularCostoUsd({ input_tokens: 120_000, output_tokens: 0 });
    expect(usd).toBeCloseTo(0.06, 6);
  });

  it("cobra aparte la escritura de caché de 1 hora (2x)", () => {
    const usd = calcularCostoUsd({
      input_tokens: 50,
      cache_creation_input_tokens: 20_000,
      cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 20_000 },
      output_tokens: 400,
    });
    expect(usd).toBeCloseTo((50 * 0.1 + 20_000 * 0.2 + 400 * 0.5) / 1e6, 8);
  });
});
