// Precarga diaria de respuestas guardadas.
//
// Cada mañana, antes de que lleguen los alumnos, Frevi deja respondidas las
// preguntas que más se hacen. Así el primer alumno del día que pregunta algo
// conocido recibe la respuesta al instante, en lugar de esperar al modelo.
//
// Qué preguntas precarga, en este orden y hasta FREVI_PRECARGA_MAX:
// 1. Las más hechas por los alumnos en los últimos 7 días (al menos
//    FREVI_PRECARGA_MIN_VECES veces), con la forma en que las escribieron.
//    Se saltean las que alguien marcó Mal, las que casi siempre quedaron sin
//    dato, las que tenían datos personales tapados y las que ya se contestan
//    gratis con una pregunta frecuente aprobada.
// 2. Las formas de preguntar PROPUESTAS para fichas ya APROBADAS (el ranking y
//    el catálogo de Instagram las cargan en variantes_propuestas). Las fichas en
//    borrador o pendientes no se tocan. El modelo responde con la base publicada
//    entera, así que no hace falta que la variante esté aprobada para que la
//    respuesta sea correcta; cuando la SAE la aprueba, pasa a salir gratis por la
//    pregunta frecuente y la precarga deja de pedirla.
//
// Cuánto gasta: cada respuesta precargada cuesta lo mismo que la del primer
// alumno que la habría hecho (unos US$0,0005 con la base en caché), así que en
// las preguntas que se hacen todos los días no suma gasto: solo lo adelanta a la
// mañana. Lo que sí suma son las precargadas que nadie pregunta ese día; por eso
// hay un tope propio (FREVI_PRECARGA_TOPE_USD) y nunca usa más de la mitad del
// tope de gasto del día (FREVI_TOPE_DIARIO_USD), que queda para los alumnos.
// Lo que gasta se anota en una conversación del canal "precarga", y por eso el
// tope del día lo cuenta igual que a lo demás.
//
// Cuándo se tira lo precargado: igual que cualquier respuesta guardada. Vence a
// fin del día, se deja de servir si alguien la marca Mal o la reformula, y al
// publicar otra versión de la base ya no coincide (la clave lleva la publicación).
// Con FREVI_CACHE_REVISION=1 queda pendiente hasta que alguien de la SAE la apruebe.
//
// Variables de entorno (apagada salvo que se prenda):
//   FREVI_PRECARGA=1             prende la precarga (necesita FREVI_CACHE_RESPUESTAS=1).
//   FREVI_PRECARGA_MAX=100       preguntas por día como máximo (1 a 500).
//   FREVI_PRECARGA_TOPE_USD=0.25 gasto máximo de la precarga por día.
//   FREVI_PRECARGA_MIN_VECES=3   veces que se tiene que haber hecho la pregunta en 7 días.
//
// La corre el cron de Vercel (app/api/cron/frevi-precarga) a las 10 UTC, que es
// entre las 7 y las 8 de la mañana en Argentina.

import type { Db } from "./repo";
import { contenidoPublicado, crearConversacion, guardarRespuesta } from "./repo";
import { conOrganizacion } from "./db-frevi";
import { armarPedido, fechaHoyArgentina } from "./pedido";
import { esErrorDeCapacidad, responderFrevi, type ResultadoChat } from "./chat";
import { armarVocabulario, claveComparacion, normalizarPregunta } from "./normalizar";
import { enmascararDatosPersonales } from "./privacidad";
import { buscarFaqExacta, faqsAprobadas, limitesDesdeEntorno, type FaqPublicada } from "./guardia";
import { claveContenido, configGuardadas, guardarParaOtros, MAX_CLAVE_GUARDABLE, respuestaGuardable } from "./guardadas";
import { preguntasDeLaSemana } from "./ranking-db";
import type { FilaClave } from "./ranking";
import { costoEstimadoReservaUsd } from "./modelo";

export interface ConfigPrecarga {
  activa: boolean;
  max: number;
  topeUsd: number;
  minVeces: number;
}

function numeroEntre(valor: string | undefined, porDefecto: number, min: number, max: number): number {
  const n = Number(valor);
  return valor !== undefined && valor !== "" && Number.isFinite(n) && n >= min && n <= max ? n : porDefecto;
}

export function configPrecarga(env: Record<string, string | undefined> = process.env): ConfigPrecarga {
  return {
    activa: env.FREVI_PRECARGA === "1",
    max: Math.floor(numeroEntre(env.FREVI_PRECARGA_MAX, 100, 1, 500)),
    topeUsd: numeroEntre(env.FREVI_PRECARGA_TOPE_USD, 0.25, 0, 5),
    minVeces: Math.floor(numeroEntre(env.FREVI_PRECARGA_MIN_VECES, 3, 1, 1000)),
  };
}

export interface Candidata {
  pregunta: string;
  clave: string;
  fuente: "alumnos" | "propuesta";
  /** Veces que se hizo en los últimos 7 días (0 para las propuestas). */
  veces: number;
}

const DATO_TAPADO = /\[[^\]]* oculto\]/i;
/** Largo mínimo de la clave, igual que en guardadas.ts. */
const MIN_CLAVE = 3;

/**
 * Elige qué preguntas precargar (puro, se prueba sin base). `yaGuardadas` son
 * las claves y claves de contenido que ya tienen una respuesta vigente hoy.
 */
export function elegirCandidatas(d: {
  filas: FilaClave[];
  propuestas: string[];
  faqs: FaqPublicada[];
  vocab?: Set<string>;
  yaGuardadas: Set<string>;
  config: Pick<ConfigPrecarga, "max" | "minVeces">;
}): Candidata[] {
  const elegidas: Candidata[] = [];
  const vistas = new Set(d.yaGuardadas);

  const sumar = (texto: string, fuente: Candidata["fuente"], veces: number) => {
    if (elegidas.length >= d.config.max) return;
    const pregunta = enmascararDatosPersonales(normalizarPregunta(texto, d.vocab));
    if (!pregunta || DATO_TAPADO.test(pregunta)) return;
    const clave = claveComparacion(pregunta);
    // Igual que en el chat: una pregunta larga no se guarda para otros (lib/frevi/guardadas.ts).
    if (clave.length < MIN_CLAVE || clave.length > MAX_CLAVE_GUARDABLE) return;
    const contenido = claveContenido(clave);
    if (vistas.has(clave) || (contenido && vistas.has(contenido))) return;
    // Ya sale gratis con la pregunta frecuente aprobada: no hace falta.
    if (buscarFaqExacta(pregunta, d.faqs)) return;
    vistas.add(clave);
    if (contenido) vistas.add(contenido);
    elegidas.push({ pregunta, clave, fuente, veces });
  };

  const masHechas = [...d.filas].sort((a, b) => b.veces - a.veces || a.clave.localeCompare(b.clave));
  for (const f of masHechas) {
    if (f.veces < d.config.minVeces) break;
    if (f.mal > 0) continue; // alguien dijo que la respuesta estaba mal: que la revise la SAE
    if (f.sinDato * 2 >= f.veces) continue; // casi siempre sin dato: no hay respuesta que adelantar
    if (f.porFaq * 2 >= f.veces) continue; // casi siempre la contestó una ficha
    sumar(f.pregunta, "alumnos", f.veces);
  }
  for (const p of d.propuestas) sumar(p, "propuesta", 0);
  return elegidas;
}

/** Formas de preguntar propuestas para fichas aprobadas (nunca de fichas en borrador o pendientes). */
export async function propuestasDeFichasAprobadas(db: Db): Promise<string[]> {
  const filas = await db<{ forma: string }[]>`
    select distinct unnest(variantes_propuestas) as forma
    from frevi_faq
    where estado = 'aprobada' and cardinality(variantes_propuestas) > 0`;
  return filas.map((f) => f.forma).sort((a, b) => a.localeCompare(b));
}

/** Claves y claves de contenido con una respuesta guardada vigente en esta publicación. */
export async function clavesVigentes(db: Db, publicacionId: string): Promise<Set<string>> {
  const filas = await db<{ clave: string; contenido: string | null }[]>`
    select clave, clave_contenido as contenido from frevi_respuestas_guardadas
    where publicacion_id = ${publicacionId} and estado in ('activa', 'pendiente') and vence_el > now()`;
  const claves = new Set<string>();
  for (const f of filas) {
    claves.add(f.clave);
    if (f.contenido) claves.add(f.contenido);
  }
  return claves;
}

function inicioDelDiaArgentina(ahora = new Date()): string {
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(ahora);
  return `${dia}T00:00:00-03:00`;
}

/** Lo gastado hoy en toda la organización y lo que gastó la precarga. */
export async function gastoDeHoy(db: Db): Promise<{ total: number; precarga: number }> {
  const [g] = await db<{ total: string | null; precarga: string | null }[]>`
    select coalesce(sum(m.costo_usd), 0) as total,
           coalesce(sum(m.costo_usd) filter (where c.canal = 'precarga'), 0) as precarga
    from frevi_mensajes m
    join frevi_conversaciones c on c.id = m.conversacion_id
    where m.creado_el >= ${inicioDelDiaArgentina()}::timestamptz`;
  return { total: Number(g?.total ?? 0), precarga: Number(g?.precarga ?? 0) };
}

/** ¿Alcanza la plata para una precarga más? Deja siempre la mitad del tope del día para los alumnos. */
export function hayPresupuesto(d: {
  gastoHoy: number;
  gastoPrecarga: number;
  estimado: number;
  topePrecarga: number;
  topeDiario: number;
}): "si" | "tope_precarga" | "tope_diario" {
  if (d.gastoPrecarga + d.estimado > d.topePrecarga) return "tope_precarga";
  if (d.topeDiario > 0 && d.gastoHoy + d.estimado > d.topeDiario / 2) return "tope_diario";
  return "si";
}

/** Borra las conversaciones de la precarga de más de `dias` días (la llama el cron diario). */
export async function borrarPrecargaVieja(db: Db, dias = 90): Promise<number> {
  const filas = await db`
    delete from frevi_conversaciones
    where canal = 'precarga' and creado_el < now() - make_interval(days => ${dias})`;
  return filas.count;
}

export interface ResultadoPrecarga {
  candidatas: number;
  respondidas: number;
  guardadas: number;
  sinDato: number;
  errores: number;
  gastoUsd: number;
  /** Por qué terminó antes de responder todas, si terminó antes. */
  corte: "tope_precarga" | "tope_diario" | "ocupado" | "tiempo" | "errores" | null;
  nota?: string;
}

export interface DependenciasPrecarga {
  responder?: (pedido: Parameters<typeof responderFrevi>[0]) => Promise<ResultadoChat>;
  ahora?: () => number;
  /** Segundos máximos de la corrida (la función de Vercel tiene 300). */
  segundos?: number;
  env?: Record<string, string | undefined>;
}

/**
 * Corre la precarga de una organización (facultad). No guarda nada si la caché
 * o la precarga están apagadas. Cada llamada al modelo va fuera de la
 * transacción, como en el chat, para no tener una conexión abierta esperando.
 */
export async function correrPrecarga(organizacionId: string, deps: DependenciasPrecarga = {}): Promise<ResultadoPrecarga> {
  const env = deps.env ?? process.env;
  const config = configPrecarga(env);
  const cache = configGuardadas(env);
  const vacio: ResultadoPrecarga = {
    candidatas: 0,
    respondidas: 0,
    guardadas: 0,
    sinDato: 0,
    errores: 0,
    gastoUsd: 0,
    corte: null,
  };
  if (!config.activa) return { ...vacio, nota: "Precarga apagada (FREVI_PRECARGA)." };
  if (!cache.activa) return { ...vacio, nota: "Caché de respuestas apagada (FREVI_CACHE_RESPUESTAS)." };

  const responder = deps.responder ?? ((p) => responderFrevi(p));
  const ahora = deps.ahora ?? Date.now;
  const limiteMs = (deps.segundos ?? 240) * 1000;
  const inicio = ahora();
  const topeDiario = limitesDesdeEntorno(env).topeDiarioUsd;

  const preparado = await conOrganizacion(organizacionId, async (db) => {
    const contenido = await contenidoPublicado(db);
    if (!contenido || !contenido.publicacionId) return null;
    const vocab = armarVocabulario(contenido.baseMd);
    const faqs = faqsAprobadas(contenido.baseMd);
    const [filas, propuestas, ya, gasto] = await Promise.all([
      preguntasDeLaSemana(db, 7),
      propuestasDeFichasAprobadas(db),
      clavesVigentes(db, contenido.publicacionId),
      gastoDeHoy(db),
    ]);
    const candidatas = elegirCandidatas({ filas, propuestas, faqs, vocab, yaGuardadas: ya, config });
    return { contenido, candidatas, gasto };
  });
  if (!preparado) return { ...vacio, nota: "Todavía no hay una versión publicada." };

  const { contenido, candidatas } = preparado;
  const resultado: ResultadoPrecarga = { ...vacio, candidatas: candidatas.length };
  if (!candidatas.length) return resultado;

  let gastoHoy = preparado.gasto.total;
  let gastoPrecarga = preparado.gasto.precarga;
  const estimado = costoEstimadoReservaUsd();
  let conversacionId: string | null = null;

  for (const c of candidatas) {
    if (ahora() - inicio > limiteMs) {
      resultado.corte = "tiempo";
      break;
    }
    // Se compara con lo que costó de verdad la última, no con el estimado de reserva
    // (que supone la respuesta más larga posible): si no, cortaría casi enseguida.
    const ultima = resultado.respondidas ? resultado.gastoUsd / resultado.respondidas : estimado;
    const plata = hayPresupuesto({
      gastoHoy,
      gastoPrecarga,
      estimado: Math.max(ultima * 2, 0.001),
      topePrecarga: config.topeUsd,
      topeDiario,
    });
    if (plata !== "si") {
      resultado.corte = plata;
      break;
    }

    // La fecha de "hoy" se toma en cada pedido y el vencimiento sale de ese mismo
    // momento: una corrida que cruza la medianoche no guarda respuestas con la fecha de ayer.
    const pedidoEl = new Date();
    const pedido = armarPedido({
      instrucciones: contenido.instrucciones,
      baseMd: contenido.baseMd,
      historial: [],
      pregunta: c.pregunta,
      hoy: fechaHoyArgentina(pedidoEl),
    });
    let r: ResultadoChat;
    try {
      r = await responder(pedido);
    } catch (e) {
      if (esErrorDeCapacidad(e)) {
        resultado.corte = "ocupado";
        break;
      }
      console.error("[frevi] precarga: error al responder", e);
      resultado.errores++;
      if (resultado.errores >= 3) {
        resultado.corte = "errores";
        break;
      }
      continue;
    }
    resultado.respondidas++;
    resultado.gastoUsd += r.costoUsd;
    gastoHoy += r.costoUsd;
    gastoPrecarga += r.costoUsd;
    if (r.sinDato) resultado.sinDato++;

    const guardo = await conOrganizacion(organizacionId, async (db) => {
      if (!conversacionId) {
        conversacionId = await crearConversacion(db, {
          usuarioId: null,
          canal: "precarga",
          modo: "publicada",
          publicacionId: contenido.publicacionId,
        });
      }
      const mensajeId = await guardarRespuesta(db, conversacionId, pedido.model, r);
      await db`update frevi_mensajes set motivo = 'precarga' where id = ${mensajeId}`;
      if (!respuestaGuardable(r, `${contenido.instrucciones}\n${contenido.baseMd}`)) return false;
      return guardarParaOtros(db, {
        publicacionId: contenido.publicacionId!,
        clave: c.clave,
        mensajeId,
        pregunta: c.pregunta,
        texto: r.texto,
        config: cache,
        origen: "precarga",
        pedidoEl,
      });
    });
    if (guardo) resultado.guardadas++;
  }
  return resultado;
}
