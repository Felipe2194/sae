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
