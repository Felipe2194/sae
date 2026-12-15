import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TextoFrevi } from "@/lib/frevi/formato";

const html = (texto: string) => renderToStaticMarkup(<TextoFrevi texto={texto} />);

describe("TextoFrevi", () => {
  it("muestra la negrita sin los asteriscos", () => {
    expect(html("El cursado arranca el **lunes 22 de marzo de 2027**.")).toBe(
      "El cursado arranca el <strong>lunes 22 de marzo de 2027</strong>.",
    );
  });

  it("deja tal cual un ** sin cerrar (respuesta a medio llegar)", () => {
    expect(html("Arranca el **lunes 22")).toBe("Arranca el **lunes 22");
  });

  it("convierte los links en enlaces, sin tomar el punto final", () => {
    expect(html("Entrá a https://autogestion.frvm.utn.edu.ar.")).toBe(
      'Entrá a <a href="https://autogestion.frvm.utn.edu.ar" target="_blank" rel="noopener noreferrer" class="text-primary break-all underline underline-offset-2">https://autogestion.frvm.utn.edu.ar</a>.',
    );
  });

  it("no interpreta HTML del modelo", () => {
    expect(html("<script>alert(1)</script> **ok**")).toBe(
      "&lt;script&gt;alert(1)&lt;/script&gt; <strong>ok</strong>",
    );
  });
});
