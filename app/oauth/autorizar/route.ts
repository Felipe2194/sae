import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { COOKIE_RETORNO_OAUTH } from "@/lib/mcp/retorno";
import { origenDe, validarPedido } from "@/lib/mcp/oauth";

// Punto de entrada de la autorización. Valida el pedido y:
//   - sin sesión: guarda a dónde volver y manda a /login (el login lee la
//     cookie y vuelve acá en vez de ir a /hoy);
//   - con sesión: pasa a /conectar, la pantalla de "Permitir".
// Es un route handler (no una página) porque tiene que poder escribir la
// cookie, y queda fuera de proxy.ts por la misma razón.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const origen = origenDe(req);
  const r = await validarPedido(url.searchParams, origen);
  if (!r.ok && "redirigir" in r) return NextResponse.redirect(r.redirigir);
  if (!r.ok) {
    return NextResponse.redirect(`${origen}/conectar?error=${encodeURIComponent(r.mostrar)}`);
  }

  const session = await auth();
  if (!session?.user) {
    const res = NextResponse.redirect(`${origen}/login`);
    res.cookies.set(COOKIE_RETORNO_OAUTH, `/oauth/autorizar${url.search}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: origen.startsWith("https://"),
      path: "/",
      maxAge: 15 * 60,
    });
    return res;
  }
  const res = NextResponse.redirect(`${origen}/conectar${url.search}`);
  res.cookies.delete(COOKIE_RETORNO_OAUTH);
  return res;
}
