'use server';

import { signIn } from '@/auth';
import { AuthError } from 'next-auth';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { obtenerIp, verificarLimiteIntentos } from '@/lib/rate-limit';
import { destinoDespuesDelLogin } from '@/lib/mcp/retorno';

const VENTANA_MS = 15 * 60 * 1000;

export async function login(
  _prevState: { error: string } | null,
  formData: FormData,
): Promise<{ error: string } | null> {
  const email = ((formData.get('email') as string | null) ?? '').trim().toLowerCase();
  const ip = obtenerIp(await headers());
  const claveIp = `login:ip:${ip}`;
  const claveEmail = `login:email:${email}`;

  const [okIp, okEmail] = await Promise.all([
    verificarLimiteIntentos(claveIp, 20, VENTANA_MS),
    verificarLimiteIntentos(claveEmail, 6, VENTANA_MS),
  ]);
  if (!okIp || !okEmail) {
    return { error: 'Demasiados intentos. Esperá unos minutos y volvé a intentar.' };
  }

  try {
    // Sin esto, el Router Cache del navegador puede reusar el HTML de /hoy
    // (u otra página) ya renderizado para la sesión anterior — mostrando
    // tareas, playlist, etc. de quien estaba antes logueado en esta pestaña.
    revalidatePath('/', 'layout');
    await signIn('credentials', {
      email,
      password: formData.get('password') as string,
      // Si una IA pidió conectarse (conector MCP) y no había sesión, se
      // vuelve a su autorización en vez de ir a /hoy.
      redirectTo: await destinoDespuesDelLogin('/hoy'),
    });
    return null;
  } catch (error) {
    if (error instanceof AuthError) {
      // No se registra el intento acá: authorize() (auth.ts) ya lo hizo antes
      // de tirar este error — es el único lugar por el que pasan tanto este
      // formulario como quien le pegue directo a /api/auth/callback/credentials
      // (ver comentario ahí). Hacerlo acá también contaba cada intento
      // fallido dos veces, bajando el límite real a la mitad del configurado.
      return { error: 'Email o contraseña incorrectos.' };
    }
    throw error; // re-lanzar el NEXT_REDIRECT de signIn
  }
}

export async function loginWithGoogle(): Promise<void> {
  revalidatePath('/', 'layout');
  await signIn('google', { redirectTo: await destinoDespuesDelLogin('/hoy') });
}
