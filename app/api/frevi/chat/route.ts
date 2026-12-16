// POST /api/frevi/chat · Chat de PRUEBA de Frevi dentro de SAE (solo usuarios con
// sesión, sección habilitada y un rol de Frevi). No es el chat público.
//
// Cuerpo: { pregunta: string, modo?: "publicada" | "borrador", conversacionId?: string }
// Respuesta: texto plano en streaming. Encabezados:
// - x-frevi-conversacion: id de la conversación, para mandarlo en la pregunta siguiente.
// - x-frevi-mensaje: id de la respuesta, para marcarla (bien / mal) desde el chat.
// - x-frevi-origen: modelo | faq | fijo | limite (de dónde salió la respuesta).
//
// Antes de llamar al modelo (lib/frevi/guardia.ts): límites por persona
// (ráfagas, minuto, hora, día, 5 preguntas por conversación, bloqueos, tope de
// gasto), texto ordenado, datos personales tapados, y respuestas sin modelo
// para saludos, intentos de inyección, pedidos ajenos a la facultad y
// preguntas frecuentes aprobadas que coinciden exacto.

import { randomUUID } from "node:crypto";
import {
  cargarContenido,
  buscarConversacion,
  crearConversacion,
  guardarPregunta,
  guardarRespuesta,
  historial,
  type Modo,
} from "@/lib/frevi/repo";
import { ErrorAccesoFrevi, sesionFrevi } from "@/lib/frevi/integracion";
import { conOrganizacion } from "@/lib/frevi/db-frevi";
import { armarPedido, fechaHoyArgentina, type MensajeHistorial } from "@/lib/frevi/pedido";
import { enmascararDatosPersonales } from "@/lib/frevi/privacidad";
import { responderFrevi } from "@/lib/frevi/chat";
import { armarVocabulario, normalizarPregunta } from "@/lib/frevi/normalizar";
import {
  MAX_LARGO_PREGUNTA,
  MENSAJE_TOPE_GASTO,
  buscarFaqExacta,
  decidirLimite,
  faqsAprobadas,
  filtrarPregunta,
  limitesDesdeEntorno,
  textoRespuestaFaq,
  type FaqPublicada,
} from "@/lib/frevi/guardia";
import { bloquear, claveUsuario, contarUso, guardarRespuestaSinModelo, trabarPorClave } from "@/lib/frevi/uso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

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

function errorJson(estado: number, mensaje: string, codigo?: string) {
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
  | { tipo: "fijo"; conversacionId: string; texto: string; origen: "faq" | "fijo" | "limite" }
  | {
      tipo: "modelo";
      conversacionId: string;
      pregunta: string;
      instrucciones: string;
      baseMd: string;
      anteriores: MensajeHistorial[];
    };

export async function POST(req: Request) {
  let usuarioId: string;
  let organizacionId: string;
  try {
    ({ usuarioId, organizacionId } = await sesionFrevi());
  } catch (e) {
    if (e instanceof ErrorAccesoFrevi) return errorJson(e.estado, e.message);
    throw e;
  }

  let cuerpo: { pregunta?: unknown; modo?: unknown; conversacionId?: unknown };
  try {
    cuerpo = await req.json();
  } catch {
    return errorJson(400, "El cuerpo tiene que ser JSON.");
  }
  const preguntaCruda = typeof cuerpo.pregunta === "string" ? cuerpo.pregunta.trim() : "";
  if (!preguntaCruda || preguntaCruda.length > MAX_LARGO_CRUDO) {
    return errorJson(400, `La pregunta tiene que tener entre 1 y ${MAX_LARGO_PREGUNTA} caracteres.`);
  }
  const modoPedido: Modo = cuerpo.modo === "borrador" ? "borrador" : "publicada";
  const conversacionPedida =
    typeof cuerpo.conversacionId === "string" && UUID.test(cuerpo.conversacionId) ? cuerpo.conversacionId : null;

  const limites = limitesDesdeEntorno();
  // Se genera antes para mandarlo en el encabezado y poder marcar la respuesta.
  const respuestaId = randomUUID();

  let preparado: Preparado;
  try {
    // Transacción corta: no se tiene una conexión abierta mientras el modelo responde.
    preparado = await conOrganizacion(organizacionId, async (db): Promise<Preparado> => {
      // De a una pregunta por persona: así una ráfaga se cuenta bien.
      await trabarPorClave(db, claveUsuario(usuarioId));

      let conversacionId: string | null = null;
      let modo = modoPedido;
      if (conversacionPedida) {
        const c = await buscarConversacion(db, conversacionPedida, usuarioId);
        if (!c) throw new ErrorFrevi(404, "No encontré esa conversación.");
        conversacionId = c.id;
        modo = c.modo; // una conversación no cambia de modo a la mitad
      }

      const conteos = await contarUso(db, { usuarioId, conversacionId, rafagaSegundos: limites.rafagaSegundos });
      const decision = decidirLimite(conteos, limites);
      if (decision.tipo === "frenar") {
        // El bloqueo se guarda y la transacción termina bien (por eso no se tira un error).
        if (decision.bloquearMinutos) await bloquear(db, usuarioId, decision.codigo, decision.bloquearMinutos);
        return { tipo: "frenado", estado: decision.estado, mensaje: decision.mensaje, codigo: decision.codigo };
      }

      const contenido = await cargarContenido(db, modo);
      if (!contenido) {
        throw new ErrorFrevi(
          409,
          modo === "publicada"
            ? "Todavía no hay una versión publicada de Frevi. Probá en modo borrador."
            : "Todavía no hay instrucciones cargadas para Frevi.",
        );
      }
      if (!conversacionId) {
        conversacionId = await crearConversacion(db, {
          usuarioId,
          canal: "prueba",
          modo,
          publicacionId: contenido.publicacionId,
        });
      }

      // Lo que se guarda y lo que viaja al modelo es la pregunta ordenada y con los datos personales tapados.
      const { vocab, faqs } = derivadosDeBase(contenido.baseMd);
      const pregunta = enmascararDatosPersonales(normalizarPregunta(preguntaCruda, vocab));
      const anteriores = await historial(db, conversacionId);
      const anterior = [...anteriores].reverse().find((m) => m.rol === "estudiante")?.contenido ?? null;
      await guardarPregunta(db, conversacionId, pregunta);

      const sinModelo = async (texto: string, origen: "faq" | "fijo" | "limite", motivo: string | null) => {
        await guardarRespuestaSinModelo(db, { id: respuestaId, conversacionId: conversacionId!, texto, origen, motivo });
        return { tipo: "fijo" as const, conversacionId: conversacionId!, texto, origen };
      };

      // 1) Filtros: saludo, inyección, fuera de tema, repetida, vacía, larga.
      const filtro = filtrarPregunta(pregunta, anterior);
      if (filtro) return sinModelo(filtro.texto, "fijo", filtro.motivo);

      // 2) Pregunta frecuente aprobada que coincide exacto: se contesta con el texto aprobado.
      const faq = buscarFaqExacta(pregunta, faqs);
      if (faq) return sinModelo(textoRespuestaFaq(faq), "faq", null);

      // 3) Tope de gasto del día: lo que necesita al modelo espera a mañana.
      if (decision.sinModelo) return sinModelo(MENSAJE_TOPE_GASTO, "limite", "tope_gasto");

      return {
        tipo: "modelo",
        conversacionId,
        pregunta,
        instrucciones: contenido.instrucciones,
        baseMd: contenido.baseMd,
        anteriores,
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
    hoy: fechaHoyArgentina(),
  });

  const codificador = new TextEncoder();
  const cuerpoRespuesta = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const resultado = await responderFrevi(pedido, (t) => controller.enqueue(codificador.encode(t)));
        await conOrganizacion(organizacionId, (db) =>
          guardarRespuesta(db, listo.conversacionId, pedido.model, resultado, respuestaId),
        );
      } catch (e) {
        console.error("[frevi] error al responder", e);
        controller.enqueue(
          codificador.encode("\n\nNo pude terminar la respuesta por un error. Probá de nuevo en un rato."),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(cuerpoRespuesta, { headers: { ...encabezados, "x-frevi-origen": "modelo" } });
}
