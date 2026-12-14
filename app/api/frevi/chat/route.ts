// POST /api/frevi/chat · Chat de PRUEBA de Frevi dentro de SAE (solo usuarios con
// sesión, sección habilitada y un rol de Frevi). No es el chat público.
//
// Cuerpo: { pregunta: string, modo?: "publicada" | "borrador", conversacionId?: string }
// Respuesta: texto plano en streaming. El id de la conversación va en el
// encabezado x-frevi-conversacion para mandarlo en la pregunta siguiente.

import { cargarContenido, buscarConversacion, crearConversacion, guardarPregunta, guardarRespuesta, historial, preguntasUltimaHora, rolFrevi, type Modo } from "@/lib/frevi/repo";
import { conUsuario, ErrorAccesoFrevi, LIMITE_PREGUNTAS_POR_HORA, sesionFrevi } from "@/lib/frevi/integracion";
import { armarPedido, fechaHoyArgentina } from "@/lib/frevi/pedido";
import { enmascararDatosPersonales } from "@/lib/frevi/privacidad";
import { responderFrevi } from "@/lib/frevi/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_LARGO_PREGUNTA = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class ErrorFrevi extends Error {
  constructor(readonly estado: number, mensaje: string) {
    super(mensaje);
  }
}

function errorJson(estado: number, mensaje: string) {
  return Response.json({ error: mensaje }, { status: estado });
}

export async function POST(req: Request) {
  let usuarioId: string;
  try {
    ({ usuarioId } = await sesionFrevi());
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
  const pregunta = typeof cuerpo.pregunta === "string" ? cuerpo.pregunta.trim() : "";
  if (!pregunta || pregunta.length > MAX_LARGO_PREGUNTA) {
    return errorJson(400, `La pregunta tiene que tener entre 1 y ${MAX_LARGO_PREGUNTA} caracteres.`);
  }
  const modoPedido: Modo = cuerpo.modo === "borrador" ? "borrador" : "publicada";
  const conversacionPedida =
    typeof cuerpo.conversacionId === "string" && UUID.test(cuerpo.conversacionId) ? cuerpo.conversacionId : null;

  // Lo que se guarda y lo que viaja al modelo es la pregunta con los datos personales tapados.
  const preguntaEnmascarada = enmascararDatosPersonales(pregunta);

  let preparado;
  try {
    // Transacción corta: no se tiene una conexión abierta mientras el modelo responde.
    preparado = await conUsuario(usuarioId, async (db) => {
      const rol = await rolFrevi(db, usuarioId);
      if (!rol) throw new ErrorFrevi(403, "No tenés un rol en Frevi. Pedíselo a quien administra la sección.");
      if ((await preguntasUltimaHora(db, usuarioId)) >= LIMITE_PREGUNTAS_POR_HORA) {
        throw new ErrorFrevi(429, "Llegaste al límite de preguntas por hora. Probá más tarde.");
      }

      let conversacionId: string;
      let modo = modoPedido;
      if (conversacionPedida) {
        const c = await buscarConversacion(db, conversacionPedida, usuarioId);
        if (!c) throw new ErrorFrevi(404, "No encontré esa conversación.");
        conversacionId = c.id;
        modo = c.modo; // una conversación no cambia de modo a la mitad
      } else {
        conversacionId = "";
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
      const anteriores = await historial(db, conversacionId);
      await guardarPregunta(db, conversacionId, preguntaEnmascarada);
      return { conversacionId, contenido, anteriores };
    });
  } catch (e) {
    if (e instanceof ErrorFrevi) return errorJson(e.estado, e.message);
    throw e;
  }

  const pedido = armarPedido({
    instrucciones: preparado.contenido.instrucciones,
    baseMd: preparado.contenido.baseMd,
    historial: preparado.anteriores,
    pregunta: preguntaEnmascarada,
    hoy: fechaHoyArgentina(),
  });

  const codificador = new TextEncoder();
  const cuerpoRespuesta = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const resultado = await responderFrevi(pedido, (t) => controller.enqueue(codificador.encode(t)));
        await conUsuario(usuarioId, (db) => guardarRespuesta(db, preparado.conversacionId, pedido.model, resultado));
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

  return new Response(cuerpoRespuesta, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-frevi-conversacion": preparado.conversacionId,
    },
  });
}
