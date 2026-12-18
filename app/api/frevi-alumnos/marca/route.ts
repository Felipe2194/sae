// POST /api/frevi-alumnos/marca · Bien / Mal de un alumno sobre una respuesta
// del chat público (etapa 4). Cuerpo: { mensajeId, bien: boolean, motivo? }.
// Solo vale para respuestas de una conversación pública del mismo dispositivo.

import { conOrganizacion } from "@/lib/frevi/db-frevi";
import { guardarMarcaAlumno, validarMarcaAlumno } from "@/lib/frevi/alumnos";
import { esTipoJson, leerJsonLimitado, vieneDeOtroSitio } from "@/lib/frevi/peticion";
import { configPublico, dispositivoDelPedido, huellaDeDispositivo } from "@/lib/frevi/huella";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const config = configPublico();
  if (!config.activo) return Response.json({ error: "Frevi todavía no está disponible." }, { status: 404 });
  if (!esTipoJson(req.headers.get("content-type"))) {
    return Response.json({ error: "Pedido inválido." }, { status: 415 });
  }
  if (vieneDeOtroSitio(req.headers)) return Response.json({ error: "Pedido no permitido." }, { status: 403 });
  const lectura = await leerJsonLimitado(req, 4 * 1024);
  const marca = validarMarcaAlumno(lectura.ok ? lectura.valor : null);
  if (!marca) return Response.json({ error: "Pedido inválido." }, { status: 400 });
  const dispositivo = dispositivoDelPedido(req.headers, config.secreto);
  if (!dispositivo) return Response.json({ error: "No encontré esa respuesta." }, { status: 404 });
  const huella = huellaDeDispositivo(dispositivo, config.secreto);
  const ok = await conOrganizacion(config.organizacionId, (db) => guardarMarcaAlumno(db, huella, marca));
  if (!ok) return Response.json({ error: "No encontré esa respuesta." }, { status: 404 });
  return Response.json({ ok: true });
}
