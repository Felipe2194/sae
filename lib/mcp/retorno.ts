import { cookies } from "next/headers";

// Cookie con la URL de /oauth/autorizar a la que hay que volver después del
// login, cuando una IA pidió conectarse y la persona no tenía sesión.
export const COOKIE_RETORNO_OAUTH = "sae_oauth_retorno";

// Para el redirectTo del login: la URL guardada si es válida (solo rutas
// propias de /oauth/autorizar, nunca otro sitio), o el destino por defecto.
// No la borra: si la contraseña estaba mal, el segundo intento tiene que
// seguir volviendo a la IA. La borra /oauth/autorizar al encontrar sesión.
export async function destinoDespuesDelLogin(porDefecto: string): Promise<string> {
  const guardado = (await cookies()).get(COOKIE_RETORNO_OAUTH)?.value;
  return guardado?.startsWith("/oauth/autorizar?") ? guardado : porDefecto;
}
