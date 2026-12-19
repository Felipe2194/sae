// Lo que hace Frevi con cada pregunta, igual en el chat de prueba del equipo
// (app/api/frevi/chat) y en el chat público de los alumnos
// (app/api/frevi-alumnos/chat). La ruta resuelve quién pregunta (sesión de SAE
// o huella de la IP) y los límites, y llama a atenderPregunta().
//
// Cuerpo: { pregunta: string, modo?: "publicada" | "borrador", conversacionId?: string }
// (el modo borrador es solo para el chat de prueba).
// Respuesta: texto plano en streaming. Encabezados:
// - x-frevi-conversacion: id de la conversación, para mandarlo en la pregunta siguiente.
// - x-frevi-mensaje: id de la respuesta, para marcarla (bien / mal).
// - x-frevi-origen: modelo | faq | guardada | fijo | limite (de dónde salió la respuesta).
//
// Antes de llamar al modelo (lib/frevi/guardia.ts): límites por persona
// (ráfagas, minuto, hora, día, 5 preguntas por conversación, bloqueos, tope de
// gasto), texto ordenado, datos personales tapados, y respuestas sin modelo
// para saludos, intentos de inyección, pedidos ajenos a la facultad y
// preguntas frecuentes aprobadas que coinciden exacto.
//
// Señales automáticas para la bandeja (lib/frevi/senales.ts): si Frevi dice que
// no tiene el dato, o si el estudiante vuelve a preguntar lo mismo con otras
// palabras a los pocos minutos, queda una señal sin que nadie marque nada.
//
// Capacidad (ver el doc "Frevi más rápido"): si la caché de respuestas está
// prendida (lib/frevi/guardadas.ts), la misma pregunta que ya respondió el
// modelo se contesta con ese texto, sin modelo. Un interruptor general
// (FREVI_MODELO_POR_MINUTO) deja de llamar al modelo en un pico y contesta
// "probá en un minuto", y lo mismo si la API devuelve que está saturada.
// Cada respuesta del modelo guarda cuánto tardó (db/frevi/medir.ts).

import { randomUUID } from "node:crypto";
import {
  cargarContenido,
  buscarConversacion,
  crearConversacion,
  guardarPregunta,
  guardarRespuesta,
  guardarTiempos,
  historial,
  textosActuales,
  type Modo,
} from "./repo";
import type { TextosFacultad } from "./perfil";
import { conOrganizacion } from "./db-frevi";
import { esTipoJson, leerJsonLimitado, vieneDeOtroSitio } from "./peticion";
import { armarPedido, fechaHoyArgentina, respuestaRechazo, type MensajeHistorial } from "./pedido";
import { enmascararDatosPersonales } from "./privacidad";
import { esErrorDeCapacidad, responderFrevi } from "./chat";
import { armarVocabulario, claveComparacion, normalizarPregunta } from "./normalizar";
import { reformulaA } from "./senales";
import { registrarSenal, ultimaRespuesta } from "./senales-db";
import {
  MAX_LARGO_PREGUNTA,
  mensajeOcupado,
  mensajeTopeGasto,
  mensajeTopeRed,
  buscarFaqExacta,
  decidirLimite,
  faqsAprobadas,
  filtrarPregunta,
  textoRespuestaFaq,
  topeConReserva,
  type FaqPublicada,
  type Limites,
} from "./guardia";
import {
  bloquear,
  CLAVE_GASTO,
  claveDe,
  claveRed,
  contarUso,
  redDe,
  guardarRespuestaSinModelo,
  releerGastoDeHoy,
  reservarRespuesta,
  trabarPorClave,
  type Quien,
} from "./uso";
import { costoEstimadoReservaUsd } from "./modelo";
import {
  buscarGuardada,
  configGuardadas,
  descartarPorAlumnos,
  guardarParaOtros,
  preguntaGuardable,
  respuestaGuardable,
} from "./guardadas";

export interface ContextoChat {
  organizacionId: string;
  quien: Quien;
  canal: "prueba" | "publico";
  limites: Limites;
}

/** Tope duro del cuerpo: más que esto ni se mira. Entre 800 y 4000, responde el filtro "larga". */
const MAX_LARGO_CRUDO = 4000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class ErrorFrevi extends Error {
  estado: number;
  constructor(estado: number, mensaje: string) {
    super(mensaje);
    this.estado = estado;
  }
}

export function errorJson(estado: number, mensaje: string, codigo?: string) {
  return Response.json({ error: mensaje, ...(codigo ? { codigo } : {}) }, { status: estado });
}

// El vocabulario (para separar palabras pegadas) y las preguntas frecuentes se
// arman una vez por texto de base: la base publicada cambia solo al publicar.
const derivados = new Map<string, { vocab: Set<string>; faqs: FaqPublicada[] }>();
function derivadosDeBase(baseMd: string) {
  let d = derivados.get(baseMd);
  if (!d) {
    if (derivados.size > 4) derivados.clear();
    d = { vocab: armarVocabulario(baseMd), faqs: faqsAprobadas(baseMd) };
    derivados.set(baseMd, d);
  }
  return d;
}

type Preparado =
  | { tipo: "frenado"; estado: number; mensaje: string; codigo: string }
  | { tipo: "fijo"; conversacionId: string; texto: string; origen: "faq" | "guardada" | "fijo" | "limite" }
  | {
      tipo: "modelo";
      conversacionId: string;
      pregunta: string;
      clave: string | null;
      /** Si se puede dejar guardada para otros, la versión publicada a la que pertenece. */
      guardarEn: string | null;
      instrucciones: string;
      baseMd: string;
      anteriores: MensajeHistorial[];
      textos: TextosFacultad;
    };

export async function atenderPregunta(req: Request, ctx: ContextoChat): Promise<Response> {
  const { organizacionId, quien, canal } = ctx;
  // Solo se acepta application/json. Un formulario de otra página no puede mandar
  // ese content-type, así que esto corta un CSRF simple (además del SameSite=Lax
  // de la cookie de sesión). Ver OWASP API Top 10.
  // Tiene que ser exactamente application/json: "text/plain; charset=application/json"
  // sale de cualquier página sin permiso (lib/frevi/peticion.ts).
  if (!esTipoJson(req.headers.get("content-type"))) {
    return errorJson(415, "El cuerpo tiene que ser application/json.");
  }
  if (vieneDeOtroSitio(req.headers)) return errorJson(403, "Pedido no permitido.");

  const lectura = await leerJsonLimitado(req);
  if (!lectura.ok) return errorJson(lectura.estado, lectura.mensaje);
  if (!lectura.valor || typeof lectura.valor !== "object") return errorJson(400, "El cuerpo tiene que ser JSON.");
  const cuerpo = lectura.valor as { pregunta?: unknown; modo?: unknown; conversacionId?: unknown };
  const preguntaCruda = typeof cuerpo.pregunta === "string" ? cuerpo.pregunta.trim() : "";
  if (!preguntaCruda || preguntaCruda.length > MAX_LARGO_CRUDO) {
    return errorJson(400, `La pregunta tiene que tener entre 1 y ${MAX_LARGO_PREGUNTA} caracteres.`);
  }
  // Un cuerpo largo que al limpiarlo (sin vocabulario) queda corto es basura repetida
  // ("aaaa…"): se corta acá para no gastar el modelo. El texto largo de verdad conserva
  // su largo y cae en el filtro "larga", que responde amablemente sin modelo.
  if (preguntaCruda.length > MAX_LARGO_PREGUNTA && normalizarPregunta(preguntaCruda).length <= MAX_LARGO_PREGUNTA) {
    return errorJson(400, `La pregunta tiene que tener entre 1 y ${MAX_LARGO_PREGUNTA} caracteres.`);
  }
  const modoPedido: Modo = canal === "prueba" && cuerpo.modo === "borrador" ? "borrador" : "publicada";
  const conversacionPedida =
    typeof cuerpo.conversacionId === "string" && UUID.test(cuerpo.conversacionId) ? cuerpo.conversacionId : null;

  const limites = ctx.limites;
  // Se genera antes para mandarlo en el encabezado y poder marcar la respuesta.
  const respuestaId = randomUUID();
  // Momento del pedido: de acá sale la fecha de "hoy" que ve el modelo y el
  // vencimiento de la respuesta si se guarda para otros (deben ser el mismo día).
  const pedidoEl = new Date();

  let preparado: Preparado;
  try {
    // Transacción corta: no se tiene una conexión abierta mientras el modelo responde.
    preparado = await conOrganizacion(organizacionId, async (db): Promise<Preparado> => {
      // De a una pregunta por persona: así una ráfaga se cuenta bien.
      await trabarPorClave(db, claveDe(quien));
      // Un dispositivo nuevo se traba también por su red: si no, 50 pedidos sin
      // cookie a la vez se contaban en paralelo y pasaban todos el tope de nuevos.
      const redQuien = redDe(quien);
      if ("nuevo" in quien && quien.nuevo && redQuien) await trabarPorClave(db, claveRed(redQuien));

      let conversacionId: string | null = null;
      let modo = modoPedido;
      if (conversacionPedida) {
        const c = await buscarConversacion(db, conversacionPedida, quien);
        if (!c) throw new ErrorFrevi(404, "No encontré esa conversación.");
        conversacionId = c.id;
        modo = c.modo; // una conversación no cambia de modo a la mitad
      }

      // Nombre y contacto de la facultad de esta organización, para los textos fijos.
      const textos = await textosActuales(db);

      const conteos = await contarUso(db, { quien, conversacionId, rafagaSegundos: limites.rafagaSegundos });
      const decision = decidirLimite(conteos, limites, new Date(), textos);
      if (decision.tipo === "frenar") {
        // El bloqueo se guarda y la transacción termina bien (por eso no se tira un error).
        if (decision.bloquearMinutos) {
          await bloquear(db, quien, decision.codigo, decision.bloquearMinutos, decision.bloquearRed === true);
        }
        return { tipo: "frenado", estado: decision.estado, mensaje: decision.mensaje, codigo: decision.codigo };
      }

      const contenido = await cargarContenido(db, modo);
      if (!contenido) {
        throw new ErrorFrevi(
          409,
          modo === "publicada"
            ? canal === "publico"
              ? "Frevi todavía no está disponible."
              : "Todavía no hay una versión publicada de Frevi. Probá en modo borrador."
            : "Todavía no hay instrucciones cargadas para Frevi.",
        );
      }
      if (!conversacionId) {
        conversacionId = await crearConversacion(db, {
          usuarioId: "usuarioId" in quien ? quien.usuarioId : null,
          huella: "huella" in quien ? quien.huella : null,
          red: "red" in quien ? (quien.red ?? null) : null,
          canal,
          modo,
          publicacionId: contenido.publicacionId,
        });
      }

      // Lo que se guarda y lo que viaja al modelo es la pregunta ordenada y con los datos personales tapados.
      const { vocab, faqs } = derivadosDeBase(contenido.baseMd);
      const pregunta = enmascararDatosPersonales(normalizarPregunta(preguntaCruda, vocab));
      const anteriores = await historial(db, conversacionId);
      const anterior = [...anteriores].reverse().find((m) => m.rol === "estudiante")?.contenido ?? null;
      const previa = anteriores.length ? await ultimaRespuesta(db, conversacionId) : null;
      await guardarPregunta(db, conversacionId, pregunta);

      const sinModelo = async (
        texto: string,
        origen: "faq" | "guardada" | "fijo" | "limite",
        motivo: string | null,
        guardadaId: string | null = null,
      ) => {
        await guardarRespuestaSinModelo(db, {
          id: respuestaId,
          conversacionId: conversacionId!,
          texto,
          origen,
          motivo,
          guardadaId,
        });
        return { tipo: "fijo" as const, conversacionId: conversacionId!, texto, origen };
      };

      // 1) Filtros: saludo, inyección, fuera de tema, repetida, vacía, larga.
      const filtro = filtrarPregunta(pregunta, anterior, textos);

      // Señal: ¿vuelve a preguntar lo mismo con otras palabras? Entonces la respuesta anterior no le sirvió.
      const reformulada = reformulaA(pregunta, previa, filtro?.motivo ?? null);
      if (reformulada && previa) {
        await registrarSenal(db, { mensajeId: reformulada, tipo: "reformulada", clave: previa.clave, detalle: pregunta });
        // Si esa respuesta estaba guardada para otros y a varios no les sirvió, deja de servirse.
        await descartarPorAlumnos(db, reformulada, "reformulada");
      }

      if (filtro) return sinModelo(filtro.texto, "fijo", filtro.motivo);

      // 2) Pregunta frecuente aprobada que coincide exacto: se contesta con el texto aprobado.
      const faq = buscarFaqExacta(pregunta, faqs);
      if (faq) return sinModelo(textoRespuestaFaq(faq), "faq", null);

      // 3) Respuesta guardada: alguien ya hizo esta misma pregunta en esta versión publicada.
      const clave = claveComparacion(pregunta).slice(0, 300) || null;
      const guardable = preguntaGuardable({
        config: configGuardadas(),
        modo,
        publicacionId: contenido.publicacionId,
        clave,
        pregunta,
        mensajesPrevios: anteriores.length,
      });
      if (guardable && clave && contenido.publicacionId) {
        const g = await buscarGuardada(db, contenido.publicacionId, clave);
        if (g) return sinModelo(g.texto, "guardada", null, g.id);
      }

      // 4) Sin modelo por ahora: tope de gasto del día (espera a mañana) o
      //    interruptor general de llamadas por minuto (probá en un minuto).
      if (decision.sinModelo) {
        if (decision.motivo === "ocupado") return sinModelo(mensajeOcupado(textos), "limite", "ocupado");
        if (decision.motivo === "tope_red") return sinModelo(mensajeTopeRed(textos), "limite", "tope_red");
        return sinModelo(mensajeTopeGasto(textos), "limite", "tope_gasto");
      }

      // Va al modelo: se reserva el gasto estimado ahora (misma transacción corta),
      // así el tope diario cuenta lo que está por gastarse y varias consultas a la
      // vez no lo pasan de largo mientras el modelo responde. guardarRespuesta()
      // pisa esta fila con el costo real cuando la respuesta termina.
      // El candado de gasto es de toda la organización y se toma recién acá (solo
      // lo que va al modelo hace fila): con el gasto releído bajo el candado, dos
      // consultas que llegan juntas ya no leen el mismo gasto y pasan las dos el tope.
      const largoEntrada =
        contenido.instrucciones.length +
        contenido.baseMd.length +
        pregunta.length +
        anteriores.reduce((n, m) => n + m.contenido.length, 0);
      const estimado = costoEstimadoReservaUsd(largoEntrada);
      await trabarPorClave(db, CLAVE_GASTO);
      const tope = topeConReserva(await releerGastoDeHoy(db, quien), limites, estimado);
      if (tope === "tope_red") return sinModelo(mensajeTopeRed(textos), "limite", "tope_red");
      if (tope) return sinModelo(mensajeTopeGasto(textos), "limite", "tope_gasto");
      await reservarRespuesta(db, { id: respuestaId, conversacionId, costoEstimadoUsd: estimado });

      return {
        tipo: "modelo",
        conversacionId,
        pregunta,
        clave,
        guardarEn: guardable ? contenido.publicacionId : null,
        instrucciones: contenido.instrucciones,
        baseMd: contenido.baseMd,
        anteriores,
        textos,
      };
    });
  } catch (e) {
    if (e instanceof ErrorFrevi) return errorJson(e.estado, e.message);
    throw e;
  }

  if (preparado.tipo === "frenado") return errorJson(preparado.estado, preparado.mensaje, preparado.codigo);

  const encabezados = {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "x-frevi-conversacion": preparado.conversacionId,
    "x-frevi-mensaje": respuestaId,
  };

  if (preparado.tipo === "fijo") {
    return new Response(preparado.texto, { headers: { ...encabezados, "x-frevi-origen": preparado.origen } });
  }

  const listo = preparado;
  const pedido = armarPedido({
    instrucciones: listo.instrucciones,
    baseMd: listo.baseMd,
    historial: listo.anteriores,
    pregunta: listo.pregunta,
    hoy: fechaHoyArgentina(pedidoEl),
    textos: listo.textos,
  });

  // Si el estudiante corta la conexión, se aborta la generación para no seguir
  // gastando tokens. La fila de la respuesta ya quedó reservada con el costo
  // estimado, así que el gasto del día no se pierde. (OWASP LLM10.)
  const corte = new AbortController();
  const abortar = () => corte.abort();
  if (req.signal.aborted) corte.abort();
  else req.signal.addEventListener("abort", abortar);

  const codificador = new TextEncoder();
  const cuerpoRespuesta = new ReadableStream<Uint8Array>({
    async start(controller) {
      const inicio = Date.now();
      let msPrimerTexto: number | null = null;
      try {
        const resultado = await responderFrevi(
          pedido,
          (t) => {
            if (msPrimerTexto === null && t) msPrimerTexto = Date.now() - inicio;
            // Si el cliente ya se fue, no tiene sentido seguir encolando.
            if (!corte.signal.aborted) controller.enqueue(codificador.encode(t));
          },
          undefined,
          corte.signal,
          respuestaRechazo(listo.textos),
        );
        const msTotal = Date.now() - inicio;
        await conOrganizacion(organizacionId, async (db) => {
          await guardarRespuesta(db, listo.conversacionId, pedido.model, resultado, respuestaId);
          await guardarTiempos(db, respuestaId, { msPrimerTexto, msTotal });
          // Respuesta guardada para los próximos que pregunten lo mismo.
          if (listo.guardarEn && listo.clave && respuestaGuardable(resultado, `${listo.instrucciones}\n${listo.baseMd}`)) {
            await guardarParaOtros(db, {
              publicacionId: listo.guardarEn,
              clave: listo.clave,
              mensajeId: respuestaId,
              pregunta: listo.pregunta,
              texto: resultado.texto,
              config: configGuardadas(),
              pedidoEl,
            });
          }
          // Señal: Frevi dijo que la base no tenía el dato.
          if (resultado.sinDato) {
            await registrarSenal(db, { mensajeId: respuestaId, tipo: "sin_dato", clave: listo.clave });
          }
        });
      } catch (e) {
        if (corte.signal.aborted) {
          // Corte por desconexión del cliente: no es un error. Queda la reserva de gasto.
          console.warn("[frevi] generación cortada: el cliente cerró la conexión");
        } else {
          const saturado = esErrorDeCapacidad(e);
          if (saturado) console.warn("[frevi] la API está saturada o en su límite", e);
          else console.error("[frevi] error al responder", e);
          try {
            controller.enqueue(
              codificador.encode(
                saturado
                  ? `\n\n${mensajeOcupado(listo.textos)}`
                  : "\n\nNo pude terminar la respuesta por un error. Probá de nuevo en un rato.",
              ),
            );
          } catch {
            // El controlador ya puede estar cerrado; se ignora.
          }
        }
      } finally {
        req.signal.removeEventListener("abort", abortar);
        try {
          controller.close();
        } catch {
          // Ya cerrado por la cancelación del cliente.
        }
      }
    },
    cancel() {
      // El cliente canceló la lectura del stream: cortar la generación.
      corte.abort();
    },
  });

  return new Response(cuerpoRespuesta, { headers: { ...encabezados, "x-frevi-origen": "modelo" } });
}
