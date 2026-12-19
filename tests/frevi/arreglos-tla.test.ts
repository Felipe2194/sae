import { describe, expect, it } from "vitest";
import { venceEl } from "../../lib/frevi/guardadas";
import { limitesDesdeEntorno, limitesPublicos, topeConReserva, type GastosHoy } from "../../lib/frevi/guardia";
import { calcularCostoUsd, costoEstimadoReservaUsd, MAX_TOKENS_FREVI } from "../../lib/frevi/modelo";
import { fechaHoyArgentina } from "../../lib/frevi/pedido";

// Casos que encontró un modelo TLA-ts de Frevi: el tope de gasto se
// pasaba con consultas simultáneas o con un costo real mayor que la reserva, y
// una respuesta guardada podía servirse con la fecha de ayer.

const sinGasto: GastosHoy = { gastoHoyUsd: 0, gastoCanalHoyUsd: 0, gastoRedHoyUsd: 0 };

describe("tope de gasto con la reserva incluida", () => {
  const l = limitesDesdeEntorno({});

  it("deja pasar mientras lo gastado más la reserva no pasa el tope", () => {
    expect(topeConReserva(sinGasto, l, 0.002)).toBeNull();
    const justo = { ...sinGasto, gastoHoyUsd: l.topeDiarioUsd - 0.002 };
    expect(topeConReserva(justo, { ...l, canalParteTope: 0, redParteTope: 0 }, 0.002)).toBeNull();
  });

  it("frena si la reserva haría pasar el tope, aunque lo gastado todavía esté debajo", () => {
    // decidirLimite() compara "gastado >= tope": con 2,999 de 3 dejaba pasar y el día terminaba arriba.
    const casi = { ...sinGasto, gastoHoyUsd: l.topeDiarioUsd - 0.001 };
    expect(topeConReserva(casi, { ...l, canalParteTope: 0, redParteTope: 0 }, 0.002)).toBe("tope_gasto");
  });

  it("la reserva de la consulta anterior (ya confirmada) cuenta para la siguiente", () => {
    // Lo que el candado de gasto garantiza: la segunda consulta relee el gasto con la reserva de la primera.
    const tope = { topeDiarioUsd: 3, canalParteTope: 0, redParteTope: 0 };
    const est = 1;
    let gastado = 1.5;
    const entra = () => topeConReserva({ ...sinGasto, gastoHoyUsd: gastado }, tope, est) === null;
    expect(entra()).toBe(true);
    gastado += est; // la primera reservó y confirmó
    expect(entra()).toBe(false); // 2,5 + 1 > 3
    expect(gastado).toBeLessThanOrEqual(tope.topeDiarioUsd);
  });

  it("aplica la parte del canal y la parte de la red", () => {
    const pub = limitesPublicos({});
    const canal = { ...sinGasto, gastoCanalHoyUsd: pub.topeDiarioUsd * pub.canalParteTope - 0.001 };
    expect(topeConReserva(canal, pub, 0.002)).toBe("tope_gasto");
    const red = { ...sinGasto, gastoRedHoyUsd: pub.topeDiarioUsd * pub.redParteTope - 0.001 };
    expect(topeConReserva(red, pub, 0.002)).toBe("tope_red");
  });

  it("con tope 0 (apagado) nunca frena", () => {
    const apagado = limitesDesdeEntorno({ FREVI_TOPE_DIARIO_USD: "0" });
    expect(topeConReserva({ ...sinGasto, gastoHoyUsd: 99 }, apagado, 1)).toBeNull();
  });
});

describe("reserva de gasto: cota de verdad", () => {
  it("cubre la peor respuesta: salida entera y toda la entrada escrita en caché de 1 hora", () => {
    for (const tokens of [500, 2000, 20_000, 60_000, 99_000, 150_000]) {
      const peor = calcularCostoUsd({
        input_tokens: 0,
        output_tokens: MAX_TOKENS_FREVI,
        cache_creation_input_tokens: tokens,
        cache_creation: { ephemeral_1h_input_tokens: tokens },
      });
      // 3 caracteres por token alcanza de sobra para el español (suele ser ~4).
      expect(costoEstimadoReservaUsd(tokens * 3)).toBeGreaterThanOrEqual(peor);
    }
  });

  it("sin largo de entrada sigue reservando al menos la salida entera", () => {
    expect(costoEstimadoReservaUsd()).toBeGreaterThan(0);
    expect(costoEstimadoReservaUsd(0)).toBe(costoEstimadoReservaUsd(1000));
  });
});

describe("respuestas guardadas: vencen según el día del pedido", () => {
  it("un pedido de las 23:59 que termina después de medianoche nace vencido", () => {
    // 23:59:30 en Córdoba del 10 de marzo; el modelo termina a las 00:00:20 del 11.
    const pedido = new Date("2027-03-11T02:59:30Z");
    const termina = new Date("2027-03-11T03:00:20Z");
    expect(fechaHoyArgentina(pedido)).toBe("2027-03-10");
    const vence = venceEl(1, pedido);
    expect(vence.getTime()).toBeLessThan(termina.getTime());
    // Antes se calculaba al guardar y la respuesta con "hoy es 10/3" quedaba vigente todo el 11.
    expect(venceEl(1, termina).getTime()).toBeGreaterThan(termina.getTime());
  });
});
