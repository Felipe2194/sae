import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { procesarCola } from "@/lib/mails/cola";

// Procesa la cola de mails. La llama un cron: el de Vercel (manda
// "Authorization: Bearer $CRON_SECRET" solo) o, en servidores propios, el
// cron del sistema con curl y el mismo encabezado. Sin sesión: por eso
// está fuera del proxy (ver el matcher de proxy.ts) y se protege con el
// secreto.
export const maxDuration = 60;

function autorizado(req: Request): boolean {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return false;
  const recibido = req.headers.get("authorization") ?? "";
  const esperado = `Bearer ${secreto}`;
  return (
    recibido.length === esperado.length && timingSafeEqual(Buffer.from(recibido), Buffer.from(esperado))
  );
}

export async function GET(req: Request) {
  if (!autorizado(req)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  // Hasta ~50 s: varias vueltas mientras haya cupo y pendientes.
  const inicio = Date.now();
  let total = { enviados: 0, fallidos: 0, reintentar: 0, pendientes: 0 };
  do {
    const r = await procesarCola();
    total = {
      enviados: total.enviados + r.enviados,
      fallidos: total.fallidos + r.fallidos,
      reintentar: total.reintentar + r.reintentar,
      pendientes: r.pendientes,
    };
    if (r.enviados + r.fallidos + r.reintentar === 0) break;
  } while (Date.now() - inicio < 45_000);
  return NextResponse.json(total);
}
