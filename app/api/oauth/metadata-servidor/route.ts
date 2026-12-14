import { json, opciones } from "@/lib/mcp/http";
import { origenDe, SCOPE } from "@/lib/mcp/oauth";

// RFC 8414: endpoints del servidor de autorización. Se sirve en
// /.well-known/oauth-authorization-server (rewrite en next.config).
export function GET(req: Request) {
  const origen = origenDe(req);
  return json({
    issuer: origen,
    authorization_endpoint: `${origen}/oauth/autorizar`,
    token_endpoint: `${origen}/oauth/token`,
    registration_endpoint: `${origen}/oauth/registro`,
    revocation_endpoint: `${origen}/oauth/revocar`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
  });
}

export const OPTIONS = opciones;
