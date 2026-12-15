'use server';

import { cookies, headers } from 'next/headers';
import { auth } from '@/auth';
import { sql } from '@/lib/db';
import { emitirCodigo, origenDeHeaders, urlRechazo, validarPedido } from '@/lib/mcp/oauth';
import { COOKIE_RETORNO_OAUTH } from '@/lib/mcp/retorno';

// "Permitir" / "Cancelar" de /conectar. Devuelve la URL de vuelta a la IA
// y el cliente navega con window.location (un redirect de Server Action a
// otro dominio quedaría sujeto a la CSP de form-action).
export async function responderConexion(
  query: string,
  permitir: boolean,
): Promise<{ url: string } | { error: string }> {
  const session = await auth();
  if (!session?.user) return { error: 'La sesión venció. Volvé a ingresar.' };
  // Ya contestó: que el próximo login no vuelva a esta pantalla.
  (await cookies()).delete(COOKIE_RETORNO_OAUTH);

  const origen = origenDeHeaders(await headers());
  const r = await validarPedido(new URLSearchParams(query), origen);
  if (!r.ok) return 'redirigir' in r ? { url: r.redirigir } : { error: r.mostrar };

  if (!permitir) return { url: urlRechazo(r.pedido) };

  const [usuario] = await sql<{ es_cuenta_generica: boolean; activo: boolean }[]>`
    select es_cuenta_generica, estado = 'activo' as activo from usuario where id = ${session.user.id}
  `;
  if (!usuario?.activo) return { error: 'Tu cuenta no está activa.' };
  if (usuario.es_cuenta_generica) {
    return { error: 'La cuenta de oficina no se puede conectar. Entrá con tu perfil personal.' };
  }
  return { url: await emitirCodigo(r.pedido, session.user.id) };
}
