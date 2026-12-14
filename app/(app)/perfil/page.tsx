import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { withUser } from "@/lib/db";
import { PerfilForm } from "./perfil-form";
import { TokensApiCard, type TokenApiFila } from "./tokens-api-card";

type UsuarioRow = {
  nombre: string;
  email: string;
  rol: string;
  playlist_url: string | null;
  avatar_color: string | null;
  fondo_tipo: "gradiente" | "imagen" | null;
  fondo_valor: string | null;
  color_principal: string | null;
  color_principal_org: string | null;
  musica_mobile_habilitada: boolean;
  musica_habilitada: boolean;
  cumple_dia: number | null;
  cumple_mes: number | null;
  es_cuenta_generica: boolean;
};

export default async function PerfilPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { usuario, tokens } = await withUser(session.user.id, async (tx) => {
    const [[usuario], tokens] = await Promise.all([
      tx<UsuarioRow[]>`
        select
          u.nombre, u.email, u.rol::text, u.playlist_url, u.avatar_color,
          u.fondo_tipo, u.fondo_valor, u.color_principal,
          u.musica_mobile_habilitada, u.musica_habilitada,
          u.cumple_dia, u.cumple_mes, u.es_cuenta_generica,
          o.color_principal as color_principal_org
        from usuario u
        join organizacion o on o.id = u.organizacion_id
        where u.id = mi_usuario_id()
      `,
      // RLS (070_token_api.sql): solo los propios.
      tx<TokenApiFila[]>`
        select id, nombre, prefijo, creado_en::text, ultimo_uso_en::text
        from token_api
        where revocado_en is null
        order by creado_en desc
      `,
    ]);
    return { usuario, tokens: [...tokens] };
  });

  // URL pública de la app, para el ejemplo de uso de la API.
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto =
    h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const urlBase = `${proto}://${host}`;

  return (
    <PerfilForm
      nombre={usuario.nombre}
      email={usuario.email}
      rol={usuario.rol}
      playlistUrl={usuario.playlist_url}
      avatarColor={usuario.avatar_color}
      fondoTipo={usuario.fondo_tipo}
      fondoValor={usuario.fondo_valor}
      colorPrincipal={usuario.color_principal}
      colorPrincipalOrg={usuario.color_principal_org}
      musicaMobileHabilitada={usuario.musica_mobile_habilitada}
      musicaHabilitada={usuario.musica_habilitada}
      cumpleDia={usuario.cumple_dia}
      cumpleMes={usuario.cumple_mes}
      mostrarPassword={!session.user.esCuentaGenerica}
      // La cuenta de oficina la comparte todo el equipo: no genera tokens.
      extra={
        usuario.es_cuenta_generica ? null : (
          <TokensApiCard tokens={tokens} urlBase={urlBase} />
        )
      }
    />
  );
}
