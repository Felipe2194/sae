import { json, leerFormulario, opciones } from "@/lib/mcp/http";
import { revocarPorToken } from "@/lib/mcp/oauth";

// RFC 7009: la IA avisa que desconectó. Siempre 200, exista o no el token.
export async function POST(req: Request) {
  const token = (await leerFormulario(req)).get("token");
  if (token) await revocarPorToken(token);
  return json({});
}

export const OPTIONS = opciones;
