import { cookies } from "next/headers";

// Cookie con la URL de /oauth/autorizar a la que hay que volver después del
// login, cuando una IA pidió conectarse y la persona no tenía sesión.
export const COOKIE_RETORNO_OAUTH = "sae_oauth_retorno";

const PREFIJO_AUTORIZAR = "/oauth/autorizar?";

// Para el redirectTo del login: si una IA estaba esperando, la pantalla de
// "Permitir" (/conectar) con el mismo pedido; si no, el destino por defecto.
//
// Va directo a /conectar y NO a /oauth/autorizar: el login es una Server
// Action, y si su redirect apunta a un route handler que a su vez redirige,
// Next muestra /conectar pero deja en la barra la URL de /oauth/autorizar.
// Entonces el "Permitir" (otra Server Action, que se manda a la URL actual)
// terminaba en POST /oauth/autorizar → 405 y la conexión fallaba.
// /conectar valida el pedido igual que /oauth/autorizar.
//
// No borra la cookie: si la contraseña estaba mal, el segundo intento tiene
// que seguir volviendo a la IA. La borran /oauth/autorizar al encontrar
// sesión y responderConexion al contestar.
export async function destinoDespuesDelLogin(porDefecto: string): Promise<string> {
  const guardado = (await cookies()).get(COOKIE_RETORNO_OAUTH)?.value;
  return guardado?.startsWith(PREFIJO_AUTORIZAR)
    ? `/conectar?${guardado.slice(PREFIJO_AUTORIZAR.length)}`
    : porDefecto;
}
