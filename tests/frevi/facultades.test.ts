import { describe, expect, it } from "vitest";
import { aplicaA, describirAlcance, etiquetarAlcance, validarAlcance, type FacultadIndice } from "../../lib/frevi/facultad";
import { combinarPerfil, faltantesPerfil, perfilAMd, textosDePerfil } from "../../lib/frevi/perfil";
import { PERFIL_FRVM } from "../../lib/frevi/facultades/frvm";
import { perfilDe, TEXTOS_INICIALES } from "../../lib/frevi/facultades";
import { armarBaseMd, type DocumentoBase } from "../../lib/frevi/base";
import { CONTACTO_SAE, filtrarPregunta, mensajeTopeGasto, respuestasFijas } from "../../lib/frevi/guardia";
import { respuestaRechazo, reglasFijas } from "../../lib/frevi/pedido";
import { moduloDigestoRectorado, moduloResolucionesFacultad } from "../../lib/frevi/fuentes/resoluciones";
import { slugDeFuente } from "../../lib/frevi/fuentes/modulos";

const INDICE: FacultadIndice[] = [
  { codigo: "frvm", nombre: "Facultad Regional Villa María", siglas: "UTN FRVM", alias: ["Villa María", "FRVM"] },
  { codigo: "frc", nombre: "Facultad Regional Córdoba", siglas: "UTN FRC", alias: ["FRC"] },
];

describe("alcance de cada dato", () => {
  it("lo de una facultad aplica solo a ella", () => {
    const d = { emisor: "facultad" as const, alcance: [], facultad: "frvm" };
    expect(aplicaA(d, "frvm")).toBe(true);
    expect(aplicaA(d, "frc")).toBe(false);
  });

  it("lo de rectorado sin alcance aplica a todas; con alcance, solo a esas", () => {
    expect(aplicaA({ emisor: "rectorado", alcance: [], facultad: "frvm" }, "frc")).toBe(true);
    const solo = { emisor: "rectorado" as const, alcance: ["frc"], facultad: "frvm" };
    expect(aplicaA(solo, "frc")).toBe(true);
    expect(aplicaA(solo, "frvm")).toBe(false);
    expect(describirAlcance(solo)).toBe("Rectorado · FRC");
  });

  it("valida como la base", () => {
    expect(validarAlcance("facultad", [])).toBeNull();
    expect(validarAlcance("facultad", ["frvm"])).toMatch(/sin alcance/);
    expect(validarAlcance("rectorado", ["frvm", "frvm"])).toMatch(/repetidas/);
    expect(validarAlcance("rectorado", ["Córdoba"])).toMatch(/inválido/);
    expect(validarAlcance("decanato", [])).toMatch(/emisor/);
  });
});

describe("índice de facultades para rectorado", () => {
  it("etiqueta por nombre, siglas o alias, sin importar tildes", () => {
    expect(etiquetarAlcance("Se aprueba el plan para la Facultad Regional Villa Maria", INDICE)).toEqual(["frvm"]);
    expect(etiquetarAlcance("Designar docentes en UTN FRC y en la FRVM", INDICE)).toEqual(["frc", "frvm"]);
  });

  it("si no nombra ninguna, aplica a todas", () => {
    expect(etiquetarAlcance("Calendario académico 2027 de la Universidad", INDICE)).toEqual([]);
  });

  it("no confunde una sigla dentro de otra palabra", () => {
    expect(etiquetarAlcance("Ver anexo FRCX-2", INDICE)).toEqual([]);
  });
});

describe("módulos de resoluciones", () => {
  const lector = {
    async listarDesde() {
      return [
        { numero: "Res. 100/2026 CS", titulo: "Calendario 2027", fecha: "2026-12-01", texto: "Para todas las facultades." },
        { numero: "Res. 101/2026 CS", titulo: "Obra en Villa María", fecha: "2026-12-02" },
      ];
    },
  };

  it("rectorado deja cada resolución con su alcance según el índice", async () => {
    const m = moduloDigestoRectorado(lector, INDICE);
    expect(m.estado).toBe("automatico");
    const r = await m.traerNuevas!(null);
    expect(r.map((x) => [x.referencia, x.emisor, x.alcance])).toEqual([
      ["Res. 100/2026 CS", "rectorado", []],
      ["Res. 101/2026 CS", "rectorado", ["frvm"]],
    ]);
  });

  it("las de la facultad van sin alcance", async () => {
    const r = await moduloResolucionesFacultad(lector).traerNuevas!(null);
    expect(r.every((x) => x.emisor === "facultad" && x.alcance.length === 0)).toBe(true);
  });

  it("arma slugs legibles y estables", () => {
    expect(slugDeFuente("digesto_rectorado", "Res. 1234/2026 CS")).toBe("rect-res-1234-2026-cs");
    expect(slugDeFuente("drive", "  ")).toBe("drive-sin-referencia");
  });
});

describe("perfil fijo de la facultad", () => {
  it("lo cargado en la tabla reemplaza secciones enteras y avisa lo inválido", () => {
    const { perfil, errores } = combinarPerfil(PERFIL_FRVM, {
      direccion: "Av. Universidad 450",
      deportes: { actividades: [{ nombre: "Vóley" }], inscripcion: "En la SAE", confirmado: true },
      secretarias: [{ nombre: "Académica", email: "no-es-mail" }],
      color: "azul",
    });
    expect(perfil.direccion).toBe("Av. Universidad 450");
    expect(perfil.deportes.actividades.map((a) => a.nombre)).toEqual(["Vóley"]);
    expect(perfil.secretarias).toEqual([]);
    expect(errores.some((e) => /email/.test(e))).toBe(true);
    expect(errores.some((e) => /color/.test(e))).toBe(true);
    expect(PERFIL_FRVM.direccion).toBeUndefined(); // no toca el archivo
  });

  it("lista lo que falta cargar o confirmar", () => {
    const f = faltantesPerfil(PERFIL_FRVM);
    expect(f).toContain("Dirección de la facultad");
    expect(f).toContain("SAE: horario de atención");
    expect(f).toContain("Deportes: confirmar los datos");
  });

  it("lo publicado no incluye datos sin confirmar; el borrador sí, con aviso", () => {
    const publicado = perfilAMd(PERFIL_FRVM, true);
    expect(publicado).toContain("sae@frvm.utn.edu.ar");
    expect(publicado).not.toContain("diracademica@");
    expect(publicado).toMatch(/Falta confirmar .*Cooperadora/);
    const borrador = perfilAMd(PERFIL_FRVM, false);
    expect(borrador).toContain("diracademica@");
    expect(borrador).toContain("SIN CONFIRMAR");
  });

  it("es determinista", () => {
    expect(perfilAMd(structuredClone(PERFIL_FRVM), true)).toBe(perfilAMd(PERFIL_FRVM, true));
  });

  it("una facultad sin archivo arranca vacía y pide todo", () => {
    const { perfil } = perfilDe({ codigo: "frc", nombre: "Facultad Regional Córdoba", siglas: "UTN FRC" }, null);
    expect(perfil.codigo).toBe("frc");
    expect(faltantesPerfil(perfil)).toContain("Secretarías");
  });
});

describe("textos fijos por facultad", () => {
  const otra = textosDePerfil({
    ...structuredClone(PERFIL_FRVM),
    codigo: "frc",
    nombre: "Facultad Regional Córdoba",
    siglas: "UTN FRC",
    sae: { nombre: "Secretaría de Asuntos Estudiantiles", sigla: "SAE", email: "sae@frc.utn.edu.ar", confirmado: true },
    conmutador: undefined,
  });

  it("la FRVM queda como antes", () => {
    expect(TEXTOS_INICIALES.contactoSae).toBe(CONTACTO_SAE);
    expect(CONTACTO_SAE).toBe("sae@frvm.utn.edu.ar o al (353) 453-7500, interno 301");
  });

  it("otra facultad usa su nombre y su contacto", () => {
    expect(respuestasFijas(otra).saludo).toContain("UTN FRC");
    expect(filtrarPregunta("hola", undefined, otra)?.texto).toContain("UTN FRC");
    expect(mensajeTopeGasto(otra)).toContain("sae@frc.utn.edu.ar");
    expect(respuestaRechazo(otra)).not.toContain("FRVM");
    expect(reglasFijas(otra)).toContain("Facultad Regional Córdoba");
  });
});

describe("base con perfil y rectorado", () => {
  const doc = (slug: string, emisor?: "rectorado", alcance: string[] = []): DocumentoBase => ({
    slug, titulo: slug, estado: "revisado", contenido_md: `Texto ${slug}`, emisor, alcance,
  });

  it("sin perfil ni rectorado queda igual que antes", () => {
    const antes = armarBaseMd([doc("becas")], []);
    expect(antes).not.toContain("emisor=");
    expect(antes).not.toContain("perfil_facultad");
  });

  it("marca lo de rectorado y pone el perfil primero", () => {
    const base = armarBaseMd([doc("calendario", "rectorado"), doc("becas")], [], perfilAMd(PERFIL_FRVM, true));
    expect(base.indexOf("<perfil_facultad")).toBeLessThan(base.indexOf("<documento"));
    expect(base).toContain('emisor="rectorado" alcance="todas"');
    expect(base.indexOf("becas.md")).toBeLessThan(base.indexOf("calendario.md"));
  });
});
