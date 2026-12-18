// GET /api/cron/frevi-borrar · Lo llama el cron de Vercel una vez por día
// (vercel.json). Borra las conversaciones del chat público de Frevi de más de
// 90 días, con sus mensajes, marcas y señales, y los bloqueos por huella
// vencidos hace más de 90 días. Así lo dice el aviso debajo del chat.
// También borra las respuestas guardadas vencidas o descartadas hace más de 7
// días (lib/frevi/guardadas.ts) y las conversaciones de la precarga de más de
// 90 días (lib/frevi/precarga.ts).
//
// Vercel manda "Authorization: Bearer <CRON_SECRET>"; sin CRON_SECRET
// configurado, no corre.

import { conOrganizacion } from "@/lib/frevi/db-frevi";
import { borrarPublicoViejo } from "@/lib/frevi/alumnos";
import { borrarGuardadasViejas } from "@/lib/frevi/guardadas";
import { borrarPrecargaVieja } from "@/lib/frevi/precarga";
import { autorizadoCron } from "@/lib/frevi/peticion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!autorizadoCron(req.headers.get("authorization"), secreto)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }
  // Se borra aunque el chat esté apagado: lo que quedó guardado igual vence.
  const org = process.env.FREVI_PUBLICO_ORG ?? "";
  if (!UUID.test(org)) return Response.json({ ok: true, borradas: 0, nota: "Sin chat público configurado." });
  const borradas = await conOrganizacion(org, (db) => borrarPublicoViejo(db, 90));
  let guardadas = 0;
  let precarga = 0;
  try {
    guardadas = await conOrganizacion(org, (db) => borrarGuardadasViejas(db, 7));
    precarga = await conOrganizacion(org, (db) => borrarPrecargaVieja(db, 90));
  } catch (e) {
    // Sin las migraciones 008 y 009 todavía: no es motivo para fallar el cron.
    console.warn("[frevi] no se pudieron borrar respuestas guardadas o precargas viejas", e);
  }
  return Response.json({ ok: true, borradas, guardadas, precarga });
}
