// POST /api/frevi-alumnos/chat · Chat PÚBLICO de Frevi para los alumnos (etapa 4).
//
// Apagado salvo FREVI_PUBLICO=1 con FREVI_PUBLICO_ORG y FREVI_HUELLA_SECRETO
// (lib/frevi/huella.ts). Sin sesión: quien pregunta se identifica solo por la
// huella cifrada de su IP, que sirve para los límites y los bloqueos. Usa
// siempre la versión publicada y límites más bajos que el chat del equipo.
// Lo demás es igual al chat de prueba (lib/frevi/atender.ts).

import { atenderPregunta, errorJson } from "@/lib/frevi/atender";
import { limitesPublicos } from "@/lib/frevi/guardia";
import { configPublico, huellaDeIp, ipDelPedido } from "@/lib/frevi/huella";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const config = configPublico();
  if (!config.activo) {
    if (config.motivo === "mal_configurado") console.error("[frevi] chat público mal configurado: revisar FREVI_PUBLICO_ORG y FREVI_HUELLA_SECRETO");
    return errorJson(404, "Frevi todavía no está disponible.");
  }
  const huella = huellaDeIp(ipDelPedido(req.headers), config.secreto);
  return atenderPregunta(req, {
    organizacionId: config.organizacionId,
    quien: { huella },
    canal: "publico",
    limites: limitesPublicos(),
  });
}
