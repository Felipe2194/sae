import { cookies } from "next/headers";
import {
  COOKIE_PREVIEW_NAVIDAD,
  esTemporadaNavidena,
  hoyEnArgentina,
} from "@/components/features/guirnalda-navidena";
import { ICONO_NAVIDAD_BASE64, ICONO_NORMAL_BASE64 } from "@/lib/iconos-pestana";

// Ícono de la pestaña. Antes era app/icon.png + app/favicon.ico (estáticos);
// ahora se decide en cada pedido para mostrar la versión de Navidad (rojo con
// acebo) del 8/12 al 6/1, en los deploys de preview y con la vista previa
// de /navidad-preview. Sin favicon.ico: si estaba, el navegador lo podía
// preferir y la pestaña seguía naranja.
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default async function Icon() {
  const preview = (await cookies()).get(COOKIE_PREVIEW_NAVIDAD)?.value;
  const { dia, mes } = hoyEnArgentina();
  const navidad =
    !!preview || process.env.VERCEL_ENV === "preview" || esTemporadaNavidena(dia, mes);
  const png = Buffer.from(navidad ? ICONO_NAVIDAD_BASE64 : ICONO_NORMAL_BASE64, "base64");
  return new Response(png, {
    headers: {
      "Content-Type": "image/png",
      // Que al empezar/terminar la temporada el navegador lo vuelva a pedir.
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
