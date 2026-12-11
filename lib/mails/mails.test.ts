import { describe, expect, it } from "vitest";
import { armarMail } from "./armar";
import { esperaReintento } from "./cola";
import { armar, ErrorDePlantilla, parsear, textoAHtml, variablesUsadas } from "./plantilla";
import { PLANTILLAS_SUGERIDAS } from "./sugeridas";
import { ALUMNO_EJEMPLO, CONTEXTO_EJEMPLO_MODULO, contextoAlumno } from "./variables";

describe("plantillas de mail", () => {
  it("reemplaza variables, también con puntos", () => {
    const r = armar("Hola {{nombre}}, tu beca es {{beca.nombre}}.", {
      nombre: "Lucía",
      beca: { nombre: "BASE" },
    });
    expect(r.texto).toBe("Hola Lucía, tu beca es BASE.");
    expect(r.faltantes).toEqual([]);
  });

  it("avisa las variables que faltan y las deja vacías", () => {
    const r = armar("Hola {{nombre}} {{apodo}}", { nombre: "Ana" });
    expect(r.texto).toBe("Hola Ana");
    expect(r.faltantes).toEqual(["apodo"]);
  });

  it("si / sino con comparación que no distingue mayúsculas", () => {
    const t = '{{#si condicion == "aprobado"}}Aprobaste{{sino}}No aprobaste{{/si}}';
    expect(armar(t, { condicion: " Aprobado " }).texto).toBe("Aprobaste");
    expect(armar(t, { condicion: "desaprobado" }).texto).toBe("No aprobaste");
    expect(armar('{{#si x != "a"}}distinto{{/si}}', { x: "b" }).texto).toBe("distinto");
  });

  it("si con valor, negado y anidado", () => {
    const t = "{{#si legajo}}L{{legajo}}{{#si no carrera}} sin carrera{{/si}}{{sino}}sin legajo{{/si}}";
    expect(armar(t, { legajo: "12", carrera: "" }).texto).toBe("L12 sin carrera");
    expect(armar(t, { legajo: "", carrera: "X" }).texto).toBe("sin legajo");
  });

  it("cada recorre la lista y ve las variables de afuera", () => {
    const t = "{{#cada materias}}- {{materia}}: {{condicion}} ({{nombre}})\n{{/cada}}";
    const r = armar(t, {
      nombre: "Ana",
      materias: [
        { materia: "Matemática", condicion: "Aprobado" },
        { materia: "Física", condicion: "Desaprobado" },
      ],
    });
    expect(r.texto).toBe("- Matemática: Aprobado (Ana)\n- Física: Desaprobado (Ana)");
  });

  it("una etiqueta de bloque sola en su línea no deja líneas en blanco", () => {
    const t = "Notas:\n{{#cada materias}}\n- {{materia}}\n{{/cada}}\nFin\n{{#si x}}\nX\n{{/si}}\nChau";
    const r = armar(t, { materias: [{ materia: "A" }, { materia: "B" }], x: false });
    expect(r.texto).toBe("Notas:\n- A\n- B\nFin\nChau");
    // Los números de línea de los errores siguen siendo los del texto original.
    expect(() => parsear("{{#si a}}\nuno\n{{/si}}\ndos\n{{/cada}}")).toThrow(/Línea 5/);
  });

  it("errores legibles con la línea", () => {
    expect(() => parsear("hola\n{{#si x}}sin cerrar")).toThrow(/Línea 2.*falta cerrar/);
    expect(() => parsear("{{/si}}")).toThrow(ErrorDePlantilla);
    expect(() => parsear("{{#cada a}}{{/si}}")).toThrow(/no cierra nada/);
    expect(() => parsear("{{sino}}")).toThrow(/sin un \{\{#si\}\}/);
    expect(() => parsear("{{ hola mundo }}")).toThrow(/no se entiende/);
  });

  it("lista las variables usadas", () => {
    expect(variablesUsadas('{{#si a == "x"}}{{b}}{{/si}}{{#cada c}}{{d}}{{/cada}}')).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("el HTML escapa los valores: nada de lo que venga en los datos se interpreta", () => {
    const r = armarMail(
      { asunto: "Hola {{nombre}}", cuerpo: "Hola **{{nombre}}**\n\nVer https://utn.edu.ar." },
      { nombre: '<script>alert("x")</script>' },
    );
    expect(r.html).not.toContain("<script>");
    expect(r.html).toContain("&lt;script&gt;");
    expect(r.html).toContain("<strong>");
    expect(r.html).toContain('<a href="https://utn.edu.ar"');
    expect(r.texto).not.toContain("**");
    expect(textoAHtml("a\nb")).toContain("a<br>b");
  });

  it("el asunto queda en una línea", () => {
    const r = armarMail({ asunto: "Hola\n{{nombre}}", cuerpo: "x" }, { nombre: "Ana" });
    expect(r.asunto).toBe("Hola Ana");
  });

  it("las plantillas sugeridas se arman sin variables faltantes con los datos de ejemplo", () => {
    for (const p of PLANTILLAS_SUGERIDAS) {
      const r = armarMail(p, { ...CONTEXTO_EJEMPLO_MODULO[p.modulo], ...contextoAlumno(ALUMNO_EJEMPLO) });
      expect(r.faltantes, p.clave).toEqual([]);
      expect(r.texto).toContain("Lucía");
    }
  });

  it("espera entre reintentos: crece y tiene tope, y respeta lo que pide el proveedor", () => {
    expect(esperaReintento(1)).toBe(60);
    expect(esperaReintento(2)).toBe(120);
    expect(esperaReintento(10)).toBe(3600);
    expect(esperaReintento(1, 30)).toBe(30);
  });
});
