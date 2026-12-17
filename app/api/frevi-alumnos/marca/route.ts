// POST /api/frevi-alumnos/marca · Bien / Mal de un alumno sobre una respuesta
// del chat público (etapa 4). Cuerpo: { mensajeId, bien: boolean, motivo? }.
// Solo vale para respuestas de una conversación pública con la misma huella.

import { conOrganizacion } from "@/lib/frevi/db-frevi";
import { guardarMarcaAlumno, validarMarcaAlumno } from "@/lib/frevi/alumnos";
import { configPublico, huellaDeIp, ipDelPedido } from "@/lib/frevi/huella";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const config = configPublico();
  if (!config.activo) return Response.json({ error: "Frevi todavía no está disponible." }, { status: 404 });
  if (!req.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return Response.json({ error: "Pedido inválido." }, { status: 415 });
  }
  const marca = validarMarcaAlumno(await req.json().catch(() => null));
  if (!marca) return Response.json({ error: "Pedido inválido." }, { status: 400 });
  const huella = huellaDeIp(ipDelPedido(req.headers), config.secreto);
  const ok = await conOrganizacion(config.organizacionId, (db) => guardarMarcaAlumno(db, huella, marca));
  if (!ok) return Response.json({ error: "No encontré esa respuesta." }, { status: 404 });
  return Response.json({ ok: true });
}
