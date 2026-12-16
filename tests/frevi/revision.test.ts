import { describe, expect, it } from "vitest";
import { validarMarca } from "../../lib/frevi/revision";
import { puede } from "../../lib/frevi/roles";

const ID = "0b6b8c3e-6a3f-4c35-9a59-6a3c0e7f8a11";

describe("validarMarca", () => {
  it("acepta un Bien sin más datos", () => {
    const r = validarMarca({ mensajeId: ID, resultado: "correcta" });
    expect(r).toMatchObject({ ok: true, marca: { mensajeId: ID, resultado: "correcta" } });
  });

  it("rechaza ids y valores inválidos", () => {
    expect(validarMarca({ mensajeId: "1; drop table", resultado: "correcta" })).toHaveProperty("error");
    expect(validarMarca({ mensajeId: ID, resultado: "excelente" })).toHaveProperty("error");
    expect(validarMarca({ mensajeId: ID, resultado: "incorrecta", tipoProblema: "otra_cosa" })).toHaveProperty("error");
  });

  it("tapa datos personales en la corrección", () => {
    const r = validarMarca({
      mensajeId: ID,
      resultado: "incorrecta",
      tipoProblema: "dato_viejo",
      respuestaCorrecta: "La alumna con DNI 38123456 me dijo que cambió la fecha",
    });
    if (!("ok" in r)) throw new Error("esperaba ok");
    expect(r.marca.respuestaCorrecta).not.toContain("38123456");
  });

  it("deja el contacto de la SAE en la corrección", () => {
    const r = validarMarca({
      mensajeId: ID,
      resultado: "incorrecta",
      respuestaCorrecta: "Tiene que derivar a sae@frvm.utn.edu.ar",
    });
    if (!("ok" in r)) throw new Error("esperaba ok");
    expect(r.marca.respuestaCorrecta).toContain("sae@frvm.utn.edu.ar");
  });
});

describe("roles", () => {
  it("cada rol suma permisos al anterior", () => {
    expect(puede("probador", "marcar")).toBe(true);
    expect(puede("probador", "revisar")).toBe(false);
    expect(puede("editor", "revisar")).toBe(true);
    expect(puede("editor", "publicar")).toBe(false);
    expect(puede("aprobador", "publicar")).toBe(true);
    expect(puede("aprobador", "desbloquear")).toBe(false);
    expect(puede("admin", "desbloquear")).toBe(true);
    expect(puede(null, "marcar")).toBe(false);
    expect(puede("superusuario", "marcar")).toBe(false);
  });
});
