import { NextResponse } from "next/server";

// CORS abierto: estos endpoints no usan cookies (Bearer o nada), así que
// dejar que un cliente MCP que corre en el navegador los llame no expone
// ninguna sesión. Lo exige la especificación para el descubrimiento OAuth.
export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "access-control-expose-headers": "www-authenticate, mcp-session-id",
  "access-control-max-age": "86400",
};

export function json(datos: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(datos, {
    status,
    headers: { ...CORS, "cache-control": "no-store", ...extra },
  });
}

export function opciones() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

// Cuerpo de un POST OAuth: form-urlencoded según la especificación, pero
// se acepta JSON también por tolerancia con clientes.
export async function leerFormulario(req: Request): Promise<URLSearchParams> {
  const tipo = req.headers.get("content-type") ?? "";
  if (tipo.includes("application/json")) {
    const datos = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(datos)) if (v != null) p.set(k, String(v));
    return p;
  }
  return new URLSearchParams(await req.text());
}
