import { json, leerFormulario, opciones } from "@/lib/mcp/http";
import { canjearCodigo, ErrorOAuth, renovarTokens } from "@/lib/mcp/oauth";
import { obtenerIp, registrarIntento, verificarLimiteIntentos } from "@/lib/rate-limit";

export async function POST(req: Request) {
  const p = await leerFormulario(req);
  const clienteId = p.get("client_id") ?? "";
  try {
    if (!clienteId) throw new ErrorOAuth("invalid_client", "Falta client_id.", 401);

    if (p.get("grant_type") === "authorization_code") {
      // Códigos con 256 bits de azar: no se pueden adivinar, pero igual se
      // frena a quien pruebe muchos desde la misma IP.
      const clave = `oauth-token:ip:${obtenerIp(req.headers)}`;
      if (!(await verificarLimiteIntentos(clave, 30, 15 * 60 * 1000))) {
        throw new ErrorOAuth("invalid_request", "Demasiados intentos. Probá más tarde.", 429);
      }
      await registrarIntento(clave);
      return json(
        await canjearCodigo({
          codigo: p.get("code") ?? "",
          clienteId,
          redirectUri: p.get("redirect_uri") ?? "",
          verifier: p.get("code_verifier") ?? "",
          recurso: p.get("resource"),
        }),
      );
    }
    if (p.get("grant_type") === "refresh_token") {
      return json(await renovarTokens({ renovacion: p.get("refresh_token") ?? "", clienteId }));
    }
    throw new ErrorOAuth("unsupported_grant_type", "grant_type no soportado.");
  } catch (e) {
    if (e instanceof ErrorOAuth) {
      return json({ error: e.codigo, error_description: e.descripcion }, e.status);
    }
    throw e;
  }
}

export const OPTIONS = opciones;
