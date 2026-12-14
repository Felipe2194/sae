import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { obtenerIp } from "@/lib/rate-limit";
import { formatoValido, hashToken } from "./tokens";

// Límite por token: un agente que consulta "qué hay hoy" no necesita más.
// Además de cuidar la base (Neon cobra por cómputo encendido, ver
// project_neon_computo_limite), corta un loop de un agente mal armado.
const MAX_POR_VENTANA = 120;
const VENTANA = "1 hour";
// Pedidos con token inválido, por IP — que no se pueda barrer la API.
const MAX_FALLIDOS_POR_IP = 20;

export type ContextoApi = { usuarioId: string; tokenId: string };

export function errorApi(status: number, codigo: string, mensaje: string) {
  return NextResponse.json(
    { error: { codigo, mensaje } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

// Valida el header `Authorization: Bearer sae_...` y devuelve a quién
// pertenece el token, o la respuesta de error lista para devolver.
export async function autenticarApi(
  req: Request,
): Promise<ContextoApi | NextResponse> {
  const ip = obtenerIp(req.headers);
  const claveIp = `api-fallido:ip:${ip}`;

  const header = req.headers.get("authorization") ?? "";
  const token = header.match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";

  const [fila] = await sql<
    [
      {
        token_id: string | null;
        usuario_id: string | null;
        usos: number;
        fallidos: number;
      },
    ]
  >`
    select
      t.id as token_id,
      t.usuario_id,
      (
        select count(*)::int from intento_auth
        where clave = 'api:token:' || t.id::text
          and creado_en > now() - ${VENTANA}::interval
      ) as usos,
      (
        select count(*)::int from intento_auth
        where clave = ${claveIp} and creado_en > now() - interval '15 minutes'
      ) as fallidos
    from (select 1) _
    left join token_api t
      on t.token_hash = ${formatoValido(token) ? hashToken(token) : ""}
      and t.revocado_en is null
      -- Una cuenta dada de baja (o movida de organización) deja de poder
      -- usar sus tokens sin que nadie tenga que revocarlos a mano.
      and exists (
        select 1 from usuario u
        where u.id = t.usuario_id
          and u.estado = 'activo'
          and u.organizacion_id = t.organizacion_id
      )
  `;

  if (fila.fallidos >= MAX_FALLIDOS_POR_IP) {
    return errorApi(429, "demasiados_intentos", "Demasiados pedidos con token inválido. Probá de nuevo en unos minutos.");
  }

  if (!fila.token_id || !fila.usuario_id) {
    await sql`insert into intento_auth (clave) values (${claveIp})`;
    return errorApi(
      401,
      "token_invalido",
      token
        ? "El token no es válido o fue revocado."
        : "Falta el header Authorization: Bearer <token>. Generá un token en Perfil → Acceso por API.",
    );
  }

  if (fila.usos >= MAX_POR_VENTANA) {
    return errorApi(429, "limite_alcanzado", `Se alcanzó el límite de ${MAX_POR_VENTANA} pedidos por hora para este token.`);
  }

  // Registrar el uso y la fecha de último uso en un solo viaje. La limpieza
  // de intento_auth viejos la hace también el login (lib/rate-limit.ts);
  // acá se hace de vez en cuando para no sumar un delete a cada pedido.
  await Promise.all([
    sql`insert into intento_auth (clave) values (${"api:token:" + fila.token_id})`,
    sql`
      update token_api set ultimo_uso_en = now()
      where id = ${fila.token_id}
        and (ultimo_uso_en is null or ultimo_uso_en < now() - interval '1 minute')
    `,
    Math.random() < 0.05
      ? sql`delete from intento_auth where creado_en < now() - interval '1 day'`
      : null,
  ]);

  return { usuarioId: fila.usuario_id, tokenId: fila.token_id };
}
