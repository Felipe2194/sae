// POST /api/frevi-alumnos/chat · Chat PÚBLICO de Frevi para los alumnos (etapa 4).
//
// Apagado salvo FREVI_PUBLICO=1 con FREVI_PUBLICO_ORG y FREVI_HUELLA_SECRETO
// (lib/frevi/huella.ts). Sin sesión: quien pregunta se identifica por la huella
// cifrada de su dispositivo (cookie firmada) para sus límites y bloqueos, y por
// la huella de su red (IP) para el tope de la red. Usa siempre la versión
// publicada y límites más bajos que el chat del equipo.
// Lo demás es igual al chat de prueba (lib/frevi/atender.ts).

import { atenderPregunta, errorJson } from "@/lib/frevi/atender";
import { limitesPublicos } from "@/lib/frevi/guardia";
import { configPublico, quienPublico } from "@/lib/frevi/huella";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const config = configPublico();
  if (!config.activo) {
    if (config.motivo === "mal_configurado") console.error("[frevi] chat público mal configurado: revisar FREVI_PUBLICO_ORG y FREVI_HUELLA_SECRETO");
    return errorJson(404, "Frevi todavía no está disponible.");
  }
  const { huella, red, nuevaCookie } = quienPublico(req.headers, config.secreto);
  const respuesta = await atenderPregunta(req, {
    organizacionId: config.organizacionId,
    // Sin cookie es un dispositivo nuevo: tiene un tope propio por red (lib/frevi/guardia.ts).
    quien: { huella, red, nuevo: nuevaCookie !== null },
    canal: "publico",
    limites: limitesPublicos(),
  });
  // Primera visita (o cookie borrada): se le da su cookie de dispositivo.
  if (nuevaCookie) respuesta.headers.append("set-cookie", nuevaCookie);
  return respuesta;
}
