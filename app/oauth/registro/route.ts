import { json, opciones } from "@/lib/mcp/http";
import { ErrorOAuth, registrarCliente } from "@/lib/mcp/oauth";
import { obtenerIp, registrarIntento, verificarLimiteIntentos } from "@/lib/rate-limit";

// Registro dinámico de clientes (RFC 7591). Es público por diseño — así se
// conecta una IA sin que nadie cree la app a mano —, por eso se limita por IP.
export async function POST(req: Request) {
  const clave = `oauth-registro:ip:${obtenerIp(req.headers)}`;
  if (!(await verificarLimiteIntentos(clave, 20, 60 * 60 * 1000))) {
    return json({ error: "too_many_requests", error_description: "Demasiados registros. Probá más tarde." }, 429);
  }
  await registrarIntento(clave);

  try {
    const datos = await req.json().catch(() => null);
    return json(await registrarCliente(datos), 201);
  } catch (e) {
    if (e instanceof ErrorOAuth) {
      return json({ error: e.codigo, error_description: e.descripcion }, e.status);
    }
    throw e;
  }
}

export const OPTIONS = opciones;
