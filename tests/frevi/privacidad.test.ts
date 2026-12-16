import { describe, expect, it } from "vitest";
import { enmascararDatosPersonales as tapar } from "../../lib/frevi/privacidad";

describe("enmascararDatosPersonales", () => {
  it("tapa DNI, legajo, mail y teléfono", () => {
    expect(tapar("mi dni es 38.123.456")).toBe("mi dni es [DNI oculto]");
    expect(tapar("DNI 38123456")).toBe("DNI [DNI oculto]");
    expect(tapar("legajo 12345")).toContain("[legajo oculto]");
    expect(tapar("escribime a juan.perez@gmail.com")).toBe("escribime a [mail oculto]");
    expect(tapar("mi cel 353 4123456")).toContain("[teléfono oculto]");
    expect(tapar("llamame al +54 353 412-3456")).toContain("[teléfono oculto]");
  });

  it("no toca fechas, años, internos ni números de materia", () => {
    const texto =
      "el final es el 25/01/2027, plan 2023, interno 301, materia 19, Res. CD 811/2026, conmutador (353) 453-7500";
    const r = tapar(texto);
    expect(r).toContain("25/01/2027");
    expect(r).toContain("plan 2023");
    expect(r).toContain("interno 301");
    expect(r).toContain("materia 19");
    expect(r).toContain("811/2026");
  });
});

describe("enmascararDatosPersonales (claves, tarjetas, CBU y CUIL)", () => {
  it("tapa contraseñas, tarjetas, CBU y CUIL", () => {
    expect(tapar("mi contraseña es Gato1234")).not.toContain("Gato1234");
    expect(tapar("la clave del sysacad: hola99")).not.toContain("hola99");
    expect(tapar("tarjeta 4509 9535 6623 3704")).toContain("[tarjeta oculta]");
    expect(tapar("CBU 0110599520000012345678")).toContain("[CBU oculto]");
    expect(tapar("mi cuil es 20-38123456-7")).not.toContain("38123456");
  });

  it("en lo que escribe el equipo deja mails y teléfonos de las áreas", () => {
    const r = tapar("Escribí a sae@frvm.utn.edu.ar o llamá al (353) 453-7500, DNI 38123456", { contactos: false });
    expect(r).toContain("sae@frvm.utn.edu.ar");
    expect(r).toContain("(353) 453-7500");
    expect(r).not.toContain("38123456");
  });
});

