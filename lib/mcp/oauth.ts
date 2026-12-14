import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "@/lib/db";

// Servidor de autorización OAuth 2.1 mínimo para el conector MCP
// (071_mcp_oauth.sql). Lo que piden Claude, ChatGPT y la especificación MCP:
//   - registro dinámico de clientes públicos (RFC 7591), sin secreto;
//   - código de autorización con PKCE S256 obligatorio;
//   - token de acceso corto y de renovación que rota en cada uso, con
//     detección de reuso (si aparece uno ya usado, se revoca la conexión).
// Todo va por la conexión superuser: todavía no hay usuario para withUser().

export const SCOPE = "sae.lectura";
const VIDA_CODIGO = "5 minutes";
export const VIDA_ACCESO_SEG = 60 * 60; // 1 hora
const VIDA_RENOVACION = "30 days";

// ── Utilidades ────────────────────────────────────────────────────────────────

export function hashSecreto(valor: string): string {
  return createHash("sha256").update(valor).digest("hex");
}

function secreto(prefijo: string): string {
  return prefijo + randomBytes(32).toString("base64url");
}

// URL pública de la app tal como la ve quien llama (detrás de Vercel o de
// un proxy propio). Es el "issuer" y la base de todos los endpoints.
export function origenDe(req: Request): string {
  return origenDeHeaders(req.headers, new URL(req.url));
}

export function origenDeHeaders(h: Headers, url?: URL): string {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? url?.host ?? "";
  const proto =
    h.get("x-forwarded-proto")?.split(",")[0]?.trim() ??
    url?.protocol.replace(":", "") ??
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  return `${proto}://${host}`;
}

export function urlRecurso(origen: string): string {
  return `${origen}/api/mcp`;
}

// PKCE S256: BASE64URL(SHA256(verifier)) === challenge.
export function verificarPkce(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const calculado = createHash("sha256").update(verifier).digest("base64url");
  const a = Buffer.from(calculado);
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Solo https, o http a la propia máquina (clientes de escritorio y de
// terminal como Claude Code levantan un servidor local para el callback).
export function redirectUriValida(uri: string): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash) return false;
  if (url.protocol === "https:") return true;
  return (
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]")
  );
}

// El recurso (RFC 8707) que pide el cliente tiene que ser este servidor.
export function recursoValido(recurso: string | null, origen: string): boolean {
  if (!recurso) return true;
  const limpio = recurso.replace(/\/+$/, "");
  return limpio === origen || limpio === urlRecurso(origen);
}

export class ErrorOAuth extends Error {
  constructor(
    public codigo: string,
    public descripcion: string,
    public status = 400,
  ) {
    super(descripcion);
  }
}

// ── Registro de clientes ──────────────────────────────────────────────────────

export async function registrarCliente(datos: unknown) {
  const d = (datos ?? {}) as Record<string, unknown>;
  const uris = d.redirect_uris;
  if (
    !Array.isArray(uris) ||
    uris.length === 0 ||
    uris.length > 10 ||
    !uris.every((u) => typeof u === "string" && u.length <= 500 && redirectUriValida(u))
  ) {
    throw new ErrorOAuth(
      "invalid_redirect_uri",
      "redirect_uris tiene que ser una lista de URLs https (o http a localhost).",
    );
  }
  const grantTypes = (d.grant_types as string[] | undefined) ?? ["authorization_code"];
  if (!grantTypes.every((g) => g === "authorization_code" || g === "refresh_token")) {
    throw new ErrorOAuth("invalid_client_metadata", "grant_types no soportado.");
  }
  const nombre =
    typeof d.client_name === "string" && d.client_name.trim()
      ? d.client_name.trim().slice(0, 80)
      : "App sin nombre";

  const id = "sae_cliente_" + randomBytes(16).toString("base64url");
  await sql`
    insert into oauth_cliente (id, nombre, redirect_uris)
    values (${id}, ${nombre}, ${uris as string[]})
  `;
  return {
    client_id: id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: nombre,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: SCOPE,
  };
}

// ── Pedido de autorización ────────────────────────────────────────────────────

export type PedidoAutorizacion = {
  clienteId: string;
  clienteNombre: string;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  recurso: string | null;
};

// Valida los parámetros de /oauth/autorizar. Si el cliente o la
// redirect_uri no son válidos NO se puede redirigir el error al cliente
// (sería un redirect abierto): se muestra en pantalla.
export async function validarPedido(
  params: URLSearchParams,
  origen: string,
): Promise<
  | { ok: true; pedido: PedidoAutorizacion }
  | { ok: false; mostrar: string }
  | { ok: false; redirigir: string }
> {
  const clienteId = params.get("client_id") ?? "";
  const redirectUri = params.get("redirect_uri") ?? "";
  const [cliente] = clienteId
    ? await sql<{ nombre: string; redirect_uris: string[] }[]>`
        select nombre, redirect_uris from oauth_cliente where id = ${clienteId}
      `
    : [];
  if (!cliente) {
    return { ok: false, mostrar: "La app que pidió el acceso no está registrada. Volvé a agregar el conector desde tu IA." };
  }
  if (!cliente.redirect_uris.includes(redirectUri)) {
    return { ok: false, mostrar: "La dirección de vuelta de la app no coincide con la que registró." };
  }

  const state = params.get("state");
  const error = (codigo: string, descripcion: string) => {
    const url = new URL(redirectUri);
    url.searchParams.set("error", codigo);
    url.searchParams.set("error_description", descripcion);
    if (state) url.searchParams.set("state", state);
    return { ok: false as const, redirigir: url.toString() };
  };

  if (params.get("response_type") !== "code") {
    return error("unsupported_response_type", "Solo se admite response_type=code.");
  }
  const codeChallenge = params.get("code_challenge") ?? "";
  if (params.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return error("invalid_request", "PKCE con S256 es obligatorio.");
  }
  const recurso = params.get("resource");
  if (!recursoValido(recurso, origen)) {
    return error("invalid_target", "El recurso pedido no es este servidor.");
  }

  return {
    ok: true,
    pedido: {
      clienteId,
      clienteNombre: cliente.nombre,
      redirectUri,
      state,
      codeChallenge,
      recurso,
    },
  };
}

// La persona tocó "Permitir": se genera el código y la URL de vuelta.
export async function emitirCodigo(pedido: PedidoAutorizacion, usuarioId: string) {
  const codigo = secreto("sae_cod_");
  await sql`
    insert into oauth_codigo
      (codigo_hash, cliente_id, usuario_id, redirect_uri, code_challenge, recurso, expira_en)
    values (
      ${hashSecreto(codigo)}, ${pedido.clienteId}, ${usuarioId}, ${pedido.redirectUri},
      ${pedido.codeChallenge}, ${pedido.recurso}, now() + ${VIDA_CODIGO}::interval
    )
  `;
  const url = new URL(pedido.redirectUri);
  url.searchParams.set("code", codigo);
  if (pedido.state) url.searchParams.set("state", pedido.state);
  return url.toString();
}

export function urlRechazo(pedido: PedidoAutorizacion) {
  const url = new URL(pedido.redirectUri);
  url.searchParams.set("error", "access_denied");
  url.searchParams.set("error_description", "La persona no autorizó el acceso.");
  if (pedido.state) url.searchParams.set("state", pedido.state);
  return url.toString();
}

// ── Tokens ────────────────────────────────────────────────────────────────────

async function emitirTokens(conexionId: string) {
  const acceso = secreto("sae_at_");
  const renovacion = secreto("sae_rt_");
  await sql`
    insert into oauth_token (hash, conexion_id, tipo, expira_en) values
      (${hashSecreto(acceso)}, ${conexionId}, 'acceso', now() + ${VIDA_ACCESO_SEG + " seconds"}::interval),
      (${hashSecreto(renovacion)}, ${conexionId}, 'renovacion', now() + ${VIDA_RENOVACION}::interval)
  `;
  // Limpieza oportunista de lo vencido (no hace falta que sea exacta).
  if (Math.random() < 0.05) {
    await sql`delete from oauth_token where expira_en < now() - interval '1 day'`;
    await sql`delete from oauth_codigo where expira_en < now() - interval '1 day'`;
  }
  return {
    access_token: acceso,
    token_type: "Bearer",
    expires_in: VIDA_ACCESO_SEG,
    refresh_token: renovacion,
    scope: SCOPE,
  };
}

export async function canjearCodigo(p: {
  codigo: string;
  clienteId: string;
  redirectUri: string;
  verifier: string;
  recurso: string | null;
}) {
  // Marcar usado solo si no lo estaba: de dos canjes simultáneos del mismo
  // código, uno solo recibe la fila.
  const [cod] = await sql<
    {
      cliente_id: string;
      usuario_id: string;
      redirect_uri: string;
      code_challenge: string;
      recurso: string | null;
      vencido: boolean;
    }[]
  >`
    update oauth_codigo set usado_en = now()
    where codigo_hash = ${hashSecreto(p.codigo)} and usado_en is null
    returning cliente_id, usuario_id, redirect_uri, code_challenge, recurso,
              expira_en < now() as vencido
  `;
  if (!cod || cod.vencido) {
    throw new ErrorOAuth("invalid_grant", "El código no es válido, venció o ya se usó.");
  }
  if (cod.cliente_id !== p.clienteId || cod.redirect_uri !== p.redirectUri) {
    throw new ErrorOAuth("invalid_grant", "El código no corresponde a esta app.");
  }
  if (!verificarPkce(p.verifier, cod.code_challenge)) {
    throw new ErrorOAuth("invalid_grant", "code_verifier incorrecto.");
  }
  if (p.recurso && cod.recurso && p.recurso.replace(/\/+$/, "") !== cod.recurso.replace(/\/+$/, "")) {
    throw new ErrorOAuth("invalid_target", "El recurso no coincide con el autorizado.");
  }

  const [conexion] = await sql<{ id: string }[]>`
    insert into oauth_conexion (cliente_id, usuario_id, organizacion_id, recurso)
    select ${cod.cliente_id}, u.id, u.organizacion_id, ${cod.recurso}
    from usuario u where u.id = ${cod.usuario_id} and u.estado = 'activo'
    returning id
  `;
  if (!conexion) throw new ErrorOAuth("invalid_grant", "La cuenta ya no está activa.");
  return emitirTokens(conexion.id);
}

export async function renovarTokens(p: { renovacion: string; clienteId: string }) {
  const hash = hashSecreto(p.renovacion);
  const [tok] = await sql<
    { conexion_id: string; cliente_id: string; vencido: boolean; revocada: boolean; activo: boolean }[]
  >`
    update oauth_token t set usado_en = now()
    from oauth_conexion c, usuario u
    where t.hash = ${hash} and t.tipo = 'renovacion' and t.usado_en is null
      and c.id = t.conexion_id and u.id = c.usuario_id
    returning t.conexion_id, c.cliente_id, t.expira_en < now() as vencido,
              c.revocada_en is not null as revocada,
              (u.estado = 'activo' and u.organizacion_id = c.organizacion_id) as activo
  `;
  if (!tok) {
    // ¿Existía pero ya se había usado? Entonces alguien tiene una copia
    // vieja: se corta la conexión entera.
    const [reusado] = await sql<{ conexion_id: string }[]>`
      select conexion_id from oauth_token
      where hash = ${hash} and tipo = 'renovacion' and usado_en is not null
    `;
    if (reusado) {
      await sql`update oauth_conexion set revocada_en = now() where id = ${reusado.conexion_id} and revocada_en is null`;
      throw new ErrorOAuth("invalid_grant", "Token de renovación ya usado; la conexión se revocó por seguridad.");
    }
    throw new ErrorOAuth("invalid_grant", "Token de renovación inválido.");
  }
  if (tok.vencido || tok.revocada || !tok.activo || tok.cliente_id !== p.clienteId) {
    throw new ErrorOAuth("invalid_grant", "Token de renovación inválido o revocado.");
  }
  return emitirTokens(tok.conexion_id);
}

// Para /oauth/revocar (RFC 7009): revoca la conexión del token, sea de
// acceso o de renovación. Siempre responde OK aunque no exista.
export async function revocarPorToken(token: string) {
  await sql`
    update oauth_conexion set revocada_en = now()
    where revocada_en is null
      and id = (select conexion_id from oauth_token where hash = ${hashSecreto(token)})
  `;
}

// Valida el Bearer de cada pedido al MCP.
export async function validarTokenAcceso(
  token: string,
  origen: string,
): Promise<{ usuarioId: string; conexionId: string } | null> {
  if (!/^sae_at_[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [fila] = await sql<{ usuario_id: string; conexion_id: string; recurso: string | null }[]>`
    select c.usuario_id, c.id as conexion_id, c.recurso
    from oauth_token t
    join oauth_conexion c on c.id = t.conexion_id
    join usuario u on u.id = c.usuario_id
    where t.hash = ${hashSecreto(token)}
      and t.tipo = 'acceso'
      and t.expira_en > now()
      and c.revocada_en is null
      and u.estado = 'activo'
      and u.organizacion_id = c.organizacion_id
  `;
  if (!fila) return null;
  // Un token emitido para otro recurso no sirve acá (RFC 8707).
  if (fila.recurso && !recursoValido(fila.recurso, origen)) return null;
  return { usuarioId: fila.usuario_id, conexionId: fila.conexion_id };
}
