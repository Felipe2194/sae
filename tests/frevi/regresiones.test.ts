import { describe, expect, it } from "vitest";
import { decidirPublicacion, enParalelo, huellaContenido, regresiones, type DatosPublicacion } from "../../lib/frevi/regresiones";

const r = (pruebaId: string, veredicto: "pasa" | "falla" | "revisar") => ({ pruebaId, codigo: pruebaId.toUpperCase(), veredicto });

describe("regresiones", () => {
  it("solo cuenta lo que pasaba y ahora falla", () => {
    const antes = [r("p1", "pasa"), r("p2", "pasa"), r("p3", "revisar"), r("p4", "falla")];
    const ahora = [r("p1", "falla"), r("p2", "revisar"), r("p3", "falla"), r("p4", "falla"), r("p5", "falla")];
    expect(regresiones(ahora, antes)).toEqual(["P1"]);
  });
});

describe("decidir si se publica", () => {
  const base: DatosPublicacion = {
    pruebasActivas: 3,
    huella: "h1",
    corrida: { id: "c2", estado: "terminada", baseHash: "h1" },
    actual: [r("p1", "pasa"), r("p2", "pasa")],
    referencia: [r("p1", "pasa"), r("p2", "falla")],
    forzar: false,
    nota: null,
  };

  it("publica si la corrida está al día y nada se cayó", () => {
    const d = decidirPublicacion(base);
    expect(d).toEqual({ ok: true, resultado: { corrida_id: "c2", total: 2, pasan: 2, fallan: 0, revisar: 0, regresiones: [] } });
  });

  it("frena si una prueba que pasaba ahora falla, y deja publicar igual con nota", () => {
    const caida = { ...base, actual: [r("p1", "falla"), r("p2", "pasa")] };
    const d = decidirPublicacion(caida);
    expect("error" in d && d.error).toContain("P1");
    expect(decidirPublicacion({ ...caida, forzar: true, nota: null })).toMatchObject({ puedeForzar: true });
    const igual = decidirPublicacion({ ...caida, forzar: true, nota: "Cambió la fecha a propósito" });
    expect(igual).toMatchObject({ ok: true, resultado: { regresiones: ["P1"], publicado_igual: true } });
  });

  it("frena si no hay corrida sobre lo que se publica", () => {
    expect(decidirPublicacion({ ...base, corrida: null })).toMatchObject({ puedeForzar: true });
    expect(decidirPublicacion({ ...base, huella: "otra" })).toMatchObject({ puedeForzar: true });
    expect(decidirPublicacion({ ...base, corrida: null, forzar: true, nota: "urgente" })).toMatchObject({
      ok: true,
      resultado: { sin_corrida: true },
    });
  });

  it("sin pruebas activas no frena", () => {
    expect(decidirPublicacion({ ...base, pruebasActivas: 0, corrida: null })).toMatchObject({ ok: true });
  });

  it("la huella cambia con cualquier cambio", () => {
    expect(huellaContenido("a", "b")).not.toBe(huellaContenido("a", "b "));
    expect(huellaContenido("ab", "")).not.toBe(huellaContenido("a", "b"));
  });

  it("corre de a varias sin pasarse", async () => {
    let enCurso = 0;
    let maximo = 0;
    const hechos: number[] = [];
    await enParalelo([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      enCurso++;
      maximo = Math.max(maximo, enCurso);
      await new Promise((ok) => setTimeout(ok, 5));
      hechos.push(n);
      enCurso--;
    });
    expect(maximo).toBe(3);
    expect(hechos.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
