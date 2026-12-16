import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { withUser } from "@/lib/db";
import { redirectSeccionDeshabilitada, redirectSesionInvalida } from "@/lib/redirects";
import { FreviChat } from "./frevi-chat";
import { conOrganizacion } from "@/lib/frevi/db-frevi";
import { FreviIcono } from "@/components/features/frevi-icono";
import { FondoFrevi } from "./fondo-frevi";
import { puede } from "@/lib/frevi/roles";

// Frevi · paso 1: chat de PRUEBA para el equipo (no es el chat público).
// La sección arranca apagada y solo para administradores (061_frevi.sql).
export default async function FreviPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const datos = await withUser(session.user.id, async (tx) => {
    const [org] = await tx<[{ habilitado: boolean }?]>`
      select seccion_visible(frevi_habilitado, secciones_solo_admin, 'frevi') as habilitado
      from organizacion where id = mi_organizacion_id()
    `;
    if (!org) redirectSesionInvalida();
    if (!org.habilitado) return null;

    const [fila] = await tx<{ organizacion_id: string; rol: string | null }[]>`
      select mi_organizacion_id() as organizacion_id,
             coalesce((select rol from frevi_roles where usuario_id = mi_usuario_id()
              order by array_position(array['admin', 'aprobador', 'editor', 'probador'], rol) limit 1),
              -- Un administrador de SAE sin rol propio cuenta como admin de Frevi
              -- (igual podría dárselo: la política de frevi_roles se lo permite).
              case when mi_rol() = 'administrador' then 'admin' end) as rol
    `;
    return fila;
  });

  if (!datos) redirectSeccionDeshabilitada();

  // La base de conocimiento y las publicaciones están en la base de Frevi
  // (Supabase): solo se consulta si la persona puede usar el chat.
  const hayPublicacion = datos.rol
    ? await conOrganizacion(datos.organizacion_id, async (db) => {
        const [p] = await db`select 1 from frevi_publicaciones limit 1`;
        return Boolean(p);
      })
    : false;

  // Pantalla de chat a lo ancho de la sección: se come el padding del layout
  // y ocupa el alto que queda debajo del header (h-14), con su propio fondo.
  return (
    <div className="bg-background relative -m-4 flex h-[calc(100dvh-3.5rem)] min-h-[34rem] flex-col overflow-hidden md:-m-6">
      <FondoFrevi />
      <h1 className="sr-only">Frevi</h1>
      {datos.rol ? (
        <FreviChat hayPublicacion={hayPublicacion} puedeRevisar={puede(datos.rol, "revisar")}
          puedePublicar={puede(datos.rol, "publicar")}
        />
      ) : (
        <div className="relative flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <FreviIcono className="ring-card size-20 shadow-lg ring-4" />
          <p className="bg-card/85 text-muted-foreground max-w-md rounded-2xl border p-4 text-sm backdrop-blur">
            Todavía no tenés un rol en Frevi (probador, editor, aprobador o admin). Pedíselo a quien
            administra la sección.
          </p>
        </div>
      )}
    </div>
  );
}
