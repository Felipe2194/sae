import { sql } from "@/lib/db";
import { logger } from "@/lib/logger";
import { CORS, json, opciones } from "@/lib/mcp/http";
import { origenDe, validarTokenAcceso } from "@/lib/mcp/oauth";
import { procesarMensaje } from "@/lib/mcp/servidor";

// Conector MCP de SAE. Lo agrega cada persona en su IA (Claude, ChatGPT)
// con la URL https://<sae>/api/mcp; la autorización es OAuth (ver
// lib/mcp/oauth.ts), sin claves para copiar.

// Por conexión: una conversación puede usar varias herramientas, pero un
// agente en loop no debería mantener la base despierta (Neon cobra cómputo).
const MAX_POR_HORA = 300;

function noAutorizado(origen: string, conToken: boolean) {
  const meta = `${origen}/.well-known/oauth-protected-resource/api/mcp`;
  return json(
    { error: "invalid_token", error_description: "Falta autorización o el token venció." },
    401,
    {
      "www-authenticate": `Bearer realm="sae", resource_metadata="${meta}"${conToken ? ', error="invalid_token"' : ""}`,
    },
  );
}

export async function POST(req: Request) {
  const origen = origenDe(req);
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";
  const acceso = token ? await validarTokenAcceso(token, origen) : null;
  if (!acceso) return noAutorizado(origen, !!token);

  const clave = `mcp:conexion:${acceso.conexionId}`;
  const [uso] = await sql<{ n: number }[]>`
    select count(*)::int as n from intento_auth
    where clave = ${clave} and creado_en > now() - interval '1 hour'
  `;
  if (uso.n >= MAX_POR_HORA) {
    return json(
      { jsonrpc: "2.0", id: null, error: { code: -32000, message: `Límite de ${MAX_POR_HORA} pedidos por hora alcanzado.` } },
      429,
    );
  }
  await Promise.all([
    sql`insert into intento_auth (clave) values (${clave})`,
    sql`
      update oauth_conexion set ultimo_uso_en = now()
      where id = ${acceso.conexionId}
        and (ultimo_uso_en is null or ultimo_uso_en < now() - interval '1 minute')
    `,
  ]);

  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido." } }, 400);
  }

  try {
    const mensajes = Array.isArray(cuerpo) ? cuerpo : [cuerpo];
    const respuestas = (
      await Promise.all(mensajes.map((m) => procesarMensaje(m, acceso.usuarioId)))
    ).filter((r) => r !== null);
    if (respuestas.length === 0) return new Response(null, { status: 202, headers: CORS });
    return json(Array.isArray(cuerpo) ? respuestas : respuestas[0]);
  } catch (e) {
    logger.error("mcp_error", { error: e instanceof Error ? e.message : String(e) });
    const id = !Array.isArray(cuerpo) ? ((cuerpo as { id?: unknown })?.id ?? null) : null;
    return json({ jsonrpc: "2.0", id, error: { code: -32603, message: "Error interno." } }, 500);
  }
}

// Sin streaming del servidor hacia el cliente (todo es pedido/respuesta).
export function GET() {
  return new Response(null, { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } });
}

export function DELETE() {
  return new Response(null, { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } });
}

export const OPTIONS = opciones;
