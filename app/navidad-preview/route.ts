import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_PREVIEW_NAVIDAD } from "@/components/features/guirnalda-navidena";

// Vista previa de la decoración navideña antes del 8/12:
//   /navidad-preview          → la prende en este navegador (por 7 días)
//   /navidad-preview?dia=25   → además simula el 25/12 (pantalla de Navidad)
//   /navidad-preview?apagar   → la apaga
// Solo deja o borra una cookie de este navegador; no cambia nada para el
// resto del equipo. Desde el 8/12 la decoración aparece para todos sola.
//
// En producción no hace nada (solo borra la cookie si quedó): ahí Navidad
// aparece únicamente por fecha. Para verla antes, usar un deploy de preview.
export function GET(request: NextRequest) {
  const apagar =
    request.nextUrl.searchParams.has("apagar") || process.env.VERCEL_ENV === "production";
  const respuesta = NextResponse.redirect(new URL("/hoy", request.url));
  if (apagar) {
    respuesta.cookies.delete(COOKIE_PREVIEW_NAVIDAD);
  } else {
    const valor = request.nextUrl.searchParams.get("dia") === "25" ? "25" : "1";
    respuesta.cookies.set(COOKIE_PREVIEW_NAVIDAD, valor, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
  }
  return respuesta;
}
