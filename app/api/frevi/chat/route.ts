// POST /api/frevi/chat · Chat de PRUEBA de Frevi dentro de SAE (solo usuarios con
// sesión, sección habilitada y un rol de Frevi). No es el chat público
// (app/api/frevi-alumnos/chat). Lo que pasa con cada pregunta está en
// lib/frevi/atender.ts.

import { ErrorAccesoFrevi, sesionFrevi } from "@/lib/frevi/integracion";
import { atenderPregunta, errorJson } from "@/lib/frevi/atender";
import { limitesDesdeEntorno } from "@/lib/frevi/guardia";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  let usuarioId: string;
  let organizacionId: string;
  try {
    ({ usuarioId, organizacionId } = await sesionFrevi());
  } catch (e) {
    if (e instanceof ErrorAccesoFrevi) return errorJson(e.estado, e.message);
    throw e;
  }
  return atenderPregunta(req, { organizacionId, quien: { usuarioId }, canal: "prueba", limites: limitesDesdeEntorno() });
}
