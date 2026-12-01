import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { withUser } from "@/lib/db";

// Proxy de favicons para los accesos rápidos — la CSP de la app solo permite
// imágenes 'self' (ver next.config.ts), así que un <img src="https://google.com/...">
// directo queda bloqueado en el browser. Sirviéndolo desde nuestro propio
// origen evita tener que abrir img-src a terceros solo por esto.
//
// Primero se pide a Google Favicons. Google no conoce el ícono de muchos
// sistemas internos (pasa con tic.frvm.utn.edu.ar y residencias.frvm.utn.edu.ar:
// devuelve 404 y en la tarjeta quedaba el ícono genérico), así que en ese caso
// se busca en el propio sitio: el <link rel="icon"> de la página, /favicon.ico
// y, si nada de eso existe (Residencias apunta a un favicon roto), el del
// dominio padre (frvm.utn.edu.ar, con el logo de la UTN).
//
// Para no ser un proxy abierto a cualquier host, solo se sirven dominios que
// la organización tiene cargados como acceso rápido.

const TIMEOUT_MS = 4000;
const MAX_BYTES = 256 * 1024;

type Icono = { buffer: ArrayBuffer; tipo: string };

async function pedir(url: string): Promise<Response | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (favicon)" },
    });
    // Solo https, también después de seguir redirecciones.
    if (!res.ok || !res.url.startsWith("https://")) return null;
    return res;
  } catch {
    return null;
  }
}

async function comoIcono(res: Response | null): Promise<Icono | null> {
  if (!res) return null;
  const tipo = res.headers.get("content-type")?.split(";")[0].trim() ?? "";
  // Sin SVG: servido desde nuestro origen podría traer scripts si alguien
  // abre la URL directo.
  if (!tipo.startsWith("image/") || tipo === "image/svg+xml") return null;
  const buffer = await res.arrayBuffer();
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) return null;
  return { buffer, tipo };
}

// Ícono declarado en la página (<link rel="icon" | "shortcut icon" ...>), o
// /favicon.ico si la página no declara ninguno o el declarado no existe.
async function iconoDelSitio(dominio: string): Promise<Icono | null> {
  const base = `https://${dominio}/`;
  const pagina = await pedir(base);
  if (pagina && (pagina.headers.get("content-type") ?? "").includes("text/html")) {
    const html = (await pagina.text()).slice(0, 200_000);
    for (const link of html.match(/<link\b[^>]*>/gi) ?? []) {
      if (!/\brel=["']?[^"'>]*\bicon\b/i.test(link)) continue;
      const href = link.match(/\bhref=["']([^"']+)["']/i)?.[1];
      if (!href) continue;
      let url: URL;
      try {
        url = new URL(href, pagina.url);
      } catch {
        continue;
      }
      if (url.protocol !== "https:") continue;
      const icono = await comoIcono(await pedir(url.href));
      if (icono) return icono;
    }
  }
  return comoIcono(await pedir(`${base}favicon.ico`));
}

async function dominiosDeLaOrganizacion(usuarioId: string): Promise<Set<string>> {
  const filas = await withUser(usuarioId, (tx) => tx<{ url: string }[]>`select url from acceso_rapido`);
  const dominios = new Set<string>();
  for (const { url } of filas) {
    try {
      dominios.add(new URL(url).hostname.toLowerCase());
    } catch {
      // URL inválida cargada a mano: se ignora.
    }
  }
  return dominios;
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return new NextResponse(null, { status: 401 });
  }

  const dominio = new URL(req.url).searchParams.get("dominio")?.toLowerCase();
  // Un hostname simple, no una URL completa ni nada más raro.
  if (!dominio || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(dominio)) {
    return new NextResponse(null, { status: 400 });
  }

  let icono = await comoIcono(
    await pedir(`https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(dominio)}`),
  );

  if (!icono && (await dominiosDeLaOrganizacion(session.user.id)).has(dominio)) {
    icono = await iconoDelSitio(dominio);
    // Dominio padre, solo si sigue siendo un subdominio (tic.frvm.utn.edu.ar →
    // frvm.utn.edu.ar), nunca hasta algo como "edu.ar".
    const partes = dominio.split(".");
    if (!icono && partes.length > 3) {
      icono = await iconoDelSitio(partes.slice(1).join("."));
    }
  }

  if (!icono) {
    return new NextResponse(null, { status: 404 });
  }

  return new NextResponse(icono.buffer, {
    headers: {
      "content-type": icono.tipo,
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}
