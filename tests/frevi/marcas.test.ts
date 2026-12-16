import { describe, expect, it } from "vitest";
import { adivinarTema } from "../../lib/frevi/marcas";

describe("adivinarTema", () => {
  it.each([
    ["que correlativas necesito para cursar analisis 2", "correlativas"],
    ["cuando abre la beca progresar", "becas"],
    ["cuando es la mesa de finales de febrero", "calendario"],
    ["cuanto dura la regularidad en las tecnicaturas", "reglamento"],
    ["a que hora atiende la sae?", "contactos"],
    ["como saco el certificado de alumno regular", "tramites"],
    ["hola, quiero saber de deportes", "otro"],
  ])("%s → %s", (pregunta, tema) => {
    expect(adivinarTema(pregunta)).toBe(tema);
  });
});
