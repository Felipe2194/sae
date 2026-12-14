import { json, opciones } from "@/lib/mcp/http";
import { origenDe, SCOPE, urlRecurso } from "@/lib/mcp/oauth";

// RFC 9728: qué es este recurso y quién lo autoriza. Se sirve en
// /.well-known/oauth-protected-resource[/api/mcp] (rewrite en next.config).
export function GET(req: Request) {
  const origen = origenDe(req);
  return json({
    resource: urlRecurso(origen),
    authorization_servers: [origen],
    bearer_methods_supported: ["header"],
    scopes_supported: [SCOPE],
    resource_name: "SAE",
  });
}

export const OPTIONS = opciones;
