import { describe, expect, it } from "vitest";
import { configGuardadas, preguntaGuardable, respuestaGuardable, venceEl } from "../../lib/frevi/guardadas";
import { decidirLimite, limitesPublicos, MENSAJE_OCUPADO, type Conteos } from "../../lib/frevi/guardia";
import {
  cookieDispositivo,
  dispositivoDelPedido,
  esHuella,
  huellaDeDispositivo,
  huellaDeIp,
  nuevoDispositivo,
  quienPublico,
} from "../../lib/frevi/huella";
import { esErrorDeCapacidad } from "../../lib/frevi/chat";
import { claveComparacion } from "../../lib/frevi/normalizar";

const PUB = "6f1c2a3b-1111-4222-8333-944455556666";
const secreto = "s".repeat(32);

describe("respuestas guardadas: configuración", () => {
  it("están apagadas por defecto y sin revisión", () => {
    expect(configGuardadas({})).toEqual({ activa: false, revision: false, dias: 1 });
  });
  it("se prenden por entorno y los días quedan entre 1 y 7", () => {
    expect(configGuardadas({ FREVI_CACHE_RESPUESTAS: "1", FREVI_CACHE_REVISION: "1", FREVI_CACHE_DIAS: "2" })).toEqual({
      activa: true,
      revision: true,
      dias: 2,
    });
    expect(configGuardadas({ FREVI_CACHE_DIAS: "30" }).dias).toBe(1);
    expect(configGuardadas({ FREVI_CACHE_DIAS: "x" }).dias).toBe(1);
  });
});

describe("respuestas guardadas: qué pregunta se puede guardar", () => {
  const config = configGuardadas({ FREVI_CACHE_RESPUESTAS: "1" });
  const ok = {
    config,
    modo: "publicada" as const,
    publicacionId: PUB,
    clave: claveComparacion("¿Cuándo cierra la inscripción a la beca BASE?"),
    pregunta: "¿Cuándo cierra la inscripción a la beca BASE?",
    mensajesPrevios: 0,
  };

  it("la primera pregunta de una conversación en la versión publicada, sí", () => {
    expect(preguntaGuardable(ok)).toBe(true);
  });
  it("con la caché apagada, no", () => {
    expect(preguntaGuardable({ ...ok, config: configGuardadas({}) })).toBe(false);
  });
  it("en borrador o sin publicación, no", () => {
    expect(preguntaGuardable({ ...ok, modo: "borrador" })).toBe(false);
    expect(preguntaGuardable({ ...ok, publicacionId: null })).toBe(false);
  });
  it("con historial, no: la respuesta depende de lo anterior", () => {
    expect(preguntaGuardable({ ...ok, mensajesPrevios: 2 })).toBe(false);
  });
  it("con datos personales tapados, no", () => {
    expect(preguntaGuardable({ ...ok, pregunta: "Mi DNI es [DNI oculto], ¿estoy inscripto?" })).toBe(false);
  });
  it("con una clave vacía o muy corta, no", () => {
    expect(preguntaGuardable({ ...ok, clave: "" })).toBe(false);
    expect(preguntaGuardable({ ...ok, clave: "a" })).toBe(false);
  });
  it("dos formas de la misma pregunta dan la misma clave", () => {
    expect(claveComparacion("Hola! cuando cierra la inscripcion a la beca base?")).toBe(ok.clave);
  });
});

describe("respuestas guardadas: qué respuesta se puede guardar", () => {
  it("solo una respuesta completa con el dato", () => {
    expect(respuestaGuardable({ texto: "Cierra el 20 de marzo.", stopReason: "end_turn", sinDato: false })).toBe(true);
    expect(respuestaGuardable({ texto: "No tengo ese dato.", stopReason: "end_turn", sinDato: true })).toBe(false);
    expect(respuestaGuardable({ texto: "Cierra el…", stopReason: "max_tokens", sinDato: false })).toBe(false);
    expect(respuestaGuardable({ texto: "Escribile a la SAE.", stopReason: "refusal", sinDato: false })).toBe(false);
    expect(respuestaGuardable({ texto: "Escribile a la SAE.", stopReason: "fuga", sinDato: false })).toBe(false);
    expect(respuestaGuardable({ texto: "  ", stopReason: "end_turn", sinDato: false })).toBe(false);
  });
});

describe("respuestas guardadas: vencimiento", () => {
  it("vence al terminar el día en Argentina", () => {
    // 22:30 en Córdoba del 10 de marzo = 01:30 UTC del 11.
    const ahora = new Date("2027-03-11T01:30:00Z");
    expect(venceEl(1, ahora).toISOString()).toBe("2027-03-11T02:59:59.999Z");
    expect(venceEl(2, ahora).toISOString()).toBe("2027-03-12T02:59:59.999Z");
  });
});

describe("chat público: dispositivo y red", () => {
  it("la cookie del dispositivo se firma y no se puede inventar", () => {
    const { id, valor } = nuevoDispositivo(secreto);
    const h = new Headers({ cookie: `otra=1; frevi_dispositivo=${valor}` });
    expect(dispositivoDelPedido(h, secreto)).toBe(id);
    const falsa = `${"a".repeat(32)}.${"b".repeat(32)}`;
    expect(dispositivoDelPedido(new Headers({ cookie: `frevi_dispositivo=${falsa}` }), secreto)).toBeNull();
    expect(dispositivoDelPedido(h, "t".repeat(32))).toBeNull();
    expect(dispositivoDelPedido(new Headers(), secreto)).toBeNull();
  });

  it("la cookie es HttpOnly, Secure y SameSite=Lax", () => {
    const c = cookieDispositivo("x");
    expect(c).toContain("HttpOnly");
    expect(c).toContain("Secure");
    expect(c).toContain("SameSite=Lax");
  });

  it("dos alumnos en el mismo wifi tienen huellas distintas y la misma red", () => {
    const a = nuevoDispositivo(secreto).valor;
    const b = nuevoDispositivo(secreto).valor;
    const ip = { "x-real-ip": "200.45.10.1" };
    const qa = quienPublico(new Headers({ ...ip, cookie: `frevi_dispositivo=${a}` }), secreto);
    const qb = quienPublico(new Headers({ ...ip, cookie: `frevi_dispositivo=${b}` }), secreto);
    expect(qa.huella).not.toBe(qb.huella);
    expect(qa.red).toBe(qb.red);
    expect(qa.red).toBe(huellaDeIp("200.45.10.1", secreto));
    expect(qa.nuevaCookie).toBeNull();
  });

  it("sin cookie le da una nueva, y la huella del dispositivo no muestra el id", () => {
    const q = quienPublico(new Headers({ "x-real-ip": "200.45.10.1" }), secreto);
    expect(q.nuevaCookie).toMatch(/^frevi_dispositivo=[0-9a-f]{32}\.[0-9a-f]{32};/);
    expect(esHuella(q.huella)).toBe(true);
    const id = q.nuevaCookie!.split("=")[1].split(".")[0];
    expect(q.huella).toBe(huellaDeDispositivo(id, secreto));
    expect(q.huella).not.toContain(id);
  });
});

describe("chat público: tope de la red", () => {
  const l = limitesPublicos({});
  const base: Conteos = {
    ultimosSegundos: 0,
    ultimoMinuto: 0,
    ultimaHora: 0,
    ultimoDia: 0,
    enConversacion: 0,
    inyeccionesUltimaHora: 0,
    globalUltimoMinuto: 0,
    gastoHoyUsd: 0,
    bloqueadoHasta: null,
    modeloUltimoMinuto: 0,
    redUltimoMinuto: 0,
    redUltimaHora: 0,
  };

  it("viene prendido con un tope alto, pensado para el wifi de la facultad", () => {
    expect(l.redPorMinuto).toBe(60);
    expect(l.redPorHora).toBe(1200);
  });

  it("muchas sesiones desde la misma red frenan aunque cada una vaya bien", () => {
    expect(decidirLimite({ ...base, redUltimoMinuto: 60 }, l)).toMatchObject({ tipo: "frenar", estado: 429, codigo: "red" });
    expect(decidirLimite({ ...base, redUltimaHora: 1200 }, l)).toMatchObject({ codigo: "red" });
    expect(decidirLimite({ ...base, redUltimoMinuto: 59, redUltimaHora: 1199 }, l)).toMatchObject({ tipo: "seguir" });
  });

  it("se ajusta por entorno y 0 lo apaga", () => {
    const sin = limitesPublicos({ FREVI_PUBLICO_RED_POR_MINUTO: "0", FREVI_PUBLICO_RED_POR_HORA: "0" });
    expect(decidirLimite({ ...base, redUltimoMinuto: 9999, redUltimaHora: 9999 }, sin)).toMatchObject({ tipo: "seguir" });
  });
});

describe("errores de capacidad de la API", () => {
  it("reconoce 429, 529 y sobrecarga", () => {
    expect(esErrorDeCapacidad({ status: 429 })).toBe(true);
    expect(esErrorDeCapacidad({ status: 529 })).toBe(true);
    expect(esErrorDeCapacidad({ status: 500, error: { error: { type: "overloaded_error" } } })).toBe(true);
    expect(esErrorDeCapacidad({ status: 400 })).toBe(false);
    expect(esErrorDeCapacidad(new Error("x"))).toBe(false);
    expect(esErrorDeCapacidad(null)).toBe(false);
  });
  it("el mensaje para el alumno pide esperar un minuto y da el contacto", () => {
    expect(MENSAJE_OCUPADO).toContain("un minuto");
    expect(MENSAJE_OCUPADO).toContain("sae@frvm.utn.edu.ar");
  });
});
