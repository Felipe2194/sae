import { describe, expect, it } from "vitest";
import { validarMarcaAlumno } from "../../lib/frevi/alumnos";
import { configPublico, esHuella, huellaDeIp, ipDelPedido } from "../../lib/frevi/huella";
import { limitesDesdeEntorno, limitesPublicos } from "../../lib/frevi/guardia";

const ID = "6f1c2a3b-1111-4222-8333-944455556666";

describe("marca de un alumno", () => {
  it("acepta Bien sin motivo y Mal con un motivo de la lista", () => {
    expect(validarMarcaAlumno({ mensajeId: ID, bien: true, motivo: "dato_viejo" })).toEqual({ mensajeId: ID, bien: true, motivo: null });
    expect(validarMarcaAlumno({ mensajeId: ID, bien: false, motivo: "dato_viejo" })).toMatchObject({ motivo: "dato_viejo" });
  });

  it("un motivo desconocido cuenta como otro y no hay texto libre", () => {
    expect(validarMarcaAlumno({ mensajeId: ID, bien: false, motivo: "<script>" })).toMatchObject({ motivo: "otro" });
    expect(validarMarcaAlumno({ mensajeId: ID, bien: false, comentario: "hola" })).not.toHaveProperty("comentario");
  });

  it("rechaza lo que no es una marca", () => {
    expect(validarMarcaAlumno(null)).toBeNull();
    expect(validarMarcaAlumno({ mensajeId: "x", bien: true })).toBeNull();
    expect(validarMarcaAlumno({ mensajeId: ID, bien: "si" })).toBeNull();
  });
});

describe("configuración del chat público", () => {
  const secreto = "s".repeat(32);
  it("está apagado por defecto", () => {
    expect(configPublico({})).toEqual({ activo: false, motivo: "apagado" });
  });

  it("encendido pide organización y un secreto largo", () => {
    expect(configPublico({ FREVI_PUBLICO: "1", FREVI_PUBLICO_ORG: ID, FREVI_HUELLA_SECRETO: "corto" })).toMatchObject({ motivo: "mal_configurado" });
    expect(configPublico({ FREVI_PUBLICO: "1", FREVI_PUBLICO_ORG: "x", FREVI_HUELLA_SECRETO: secreto })).toMatchObject({ motivo: "mal_configurado" });
    expect(configPublico({ FREVI_PUBLICO: "1", FREVI_PUBLICO_ORG: ID, FREVI_HUELLA_SECRETO: secreto })).toEqual({
      activo: true,
      organizacionId: ID,
      secreto,
    });
  });

  it("la huella no deja ver la IP y depende del secreto", () => {
    const h = huellaDeIp("200.45.10.1", secreto);
    expect(esHuella(h)).toBe(true);
    expect(h).not.toContain("200");
    expect(huellaDeIp("200.45.10.1", secreto)).toBe(h);
    expect(huellaDeIp("200.45.10.2", secreto)).not.toBe(h);
    expect(huellaDeIp("200.45.10.1", "t".repeat(32))).not.toBe(h);
  });

  it("toma la IP que pone la plataforma", () => {
    expect(ipDelPedido(new Headers({ "x-real-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9" }))).toBe("1.2.3.4");
    // Sin x-real-ip vale el ÚLTIMO de x-forwarded-for (el que agregó el proxy); el
    // primero lo puede escribir cualquiera.
    expect(ipDelPedido(new Headers({ "x-forwarded-for": "5.6.7.8, 10.0.0.1" }))).toBe("10.0.0.1");
    expect(ipDelPedido(new Headers())).toBe("desconocida");
  });

  it("los límites públicos son más bajos y comparten el tope de gasto", () => {
    const equipo = limitesDesdeEntorno({});
    const alumnos = limitesPublicos({});
    expect(alumnos.porHora).toBeLessThan(equipo.porHora);
    expect(alumnos.porDia).toBeLessThan(equipo.porDia);
    expect(alumnos.topeDiarioUsd).toBe(equipo.topeDiarioUsd);
    expect(limitesPublicos({ FREVI_PUBLICO_POR_HORA: "10" }).porHora).toBe(10);
  });
});
