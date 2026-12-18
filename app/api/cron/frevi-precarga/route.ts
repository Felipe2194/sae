// GET /api/cron/frevi-precarga · Lo llama el cron de Vercel una vez por día
// (vercel.json, 10 UTC: entre las 7 y las 8 en Argentina). Deja respondidas las
// preguntas que más se hacen, para que el primer alumno del día las reciba al
// instante. Ver lib/frevi/precarga.ts.
//
// No hace nada si FREVI_PRECARGA o FREVI_CACHE_RESPUESTAS no están en 1.
// Vercel manda "Authorization: Bearer <CRON_SECRET>"; sin CRON_SECRET
// configurado, no corre.

import { correrPrecarga } from "@/lib/frevi/precarga";
import { autorizadoCron } from "@/lib/frevi/peticion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// La corrida se corta sola a los 240 s; lo que falte queda para el primer alumno que pregunte.
export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!autorizadoCron(req.headers.get("authorization"), secreto)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }
  const org = process.env.FREVI_PUBLICO_ORG ?? "";
  if (!UUID.test(org)) return Response.json({ ok: true, nota: "Sin chat público configurado." });
  try {
    const resultado = await correrPrecarga(org);
    console.info("[frevi] precarga", resultado);
    return Response.json({ ok: true, ...resultado });
  } catch (e) {
    // Sin la migración 009 todavía, o la base no responde: se avisa en el log y se sigue.
    console.error("[frevi] la precarga falló", e);
    return Response.json({ ok: false, error: "La precarga falló; ver el log." }, { status: 500 });
  }
}
