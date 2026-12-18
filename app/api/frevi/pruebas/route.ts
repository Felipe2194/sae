// POST /api/frevi/pruebas · Corre el set de pruebas de Frevi sobre lo APROBADO
// (lo que se publicaría), para aprobadores y admins (etapa 3 del plan de
// crecimiento). Responde enseguida con el id de la corrida y sigue en segundo
// plano: cada resultado se guarda apenas llega y la pestaña Pruebas de la
// bandeja muestra el avance. Una sola corrida en marcha por organización.
//
// Son unas decenas de llamadas al modelo (centavos de dólar por corrida).

import { after } from "next/server";
import { ErrorAccesoFrevi, sesionFrevi } from "@/lib/frevi/integracion";
import { conOrganizacion } from "@/lib/frevi/db-frevi";
import { puede } from "@/lib/frevi/roles";
import { esTipoJson, vieneDeOtroSitio } from "@/lib/frevi/peticion";
import { correrPruebas, iniciarCorrida } from "@/lib/frevi/corridas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// La corrida sigue después de responder (after) y necesita más que el minuto del chat.
export const maxDuration = 300;

export async function POST(req: Request) {
  let sesion;
  try {
    sesion = await sesionFrevi();
  } catch (e) {
    if (e instanceof ErrorAccesoFrevi) return Response.json({ error: e.message }, { status: e.estado });
    throw e;
  }
  if (!puede(sesion.rol, "publicar")) {
    return Response.json({ error: "Tu rol en Frevi no permite correr las pruebas." }, { status: 403 });
  }
  // Igual que el chat: solo JSON, así un formulario de otra página no puede dispararla.
  if (!esTipoJson(req.headers.get("content-type")) || vieneDeOtroSitio(req.headers)) {
    return Response.json({ error: "Pedido inválido." }, { status: 415 });
  }

  const { organizacionId, usuarioId } = sesion;
  const inicio = await conOrganizacion(organizacionId, (db) => iniciarCorrida(db, usuarioId));
  if ("error" in inicio) return Response.json({ error: inicio.error }, { status: 409 });

  after(() => correrPruebas(organizacionId, inicio.corridaId, inicio.contenido, inicio.pruebas));
  return Response.json({ corridaId: inicio.corridaId, total: inicio.pruebas.length }, { status: 202 });
}
