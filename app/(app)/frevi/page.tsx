import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { withUser } from "@/lib/db";
import { redirectSeccionDeshabilitada, redirectSesionInvalida } from "@/lib/redirects";
import { FreviChat } from "./frevi-chat";
import { FreviIcono } from "@/components/features/frevi-icono";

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

    const [rol] = await tx<{ rol: string }[]>`
      select rol from frevi_roles where usuario_id = mi_usuario_id() limit 1
    `;
    const [publicacion] = await tx<{ numero: number }[]>`
      select numero from frevi_publicaciones order by numero desc limit 1
    `;
    return { rol: rol?.rol ?? null, publicacion: publicacion?.numero ?? null };
  });

  if (!datos) redirectSeccionDeshabilitada();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
          <FreviIcono className="size-10" />
          Frevi
        </h1>
        <p className="text-muted-foreground text-sm">
          Chat de prueba del asistente de información para estudiantes. Lo que pregunten acá queda
          guardado para revisar las respuestas; no escriban datos personales reales.
        </p>
      </div>
      {datos.rol ? (
        <FreviChat hayPublicacion={datos.publicacion !== null} />
      ) : (
        <p className="text-muted-foreground rounded-lg border p-4 text-sm">
          Todavía no tenés un rol en Frevi (probador, editor, aprobador o admin). Pedíselo a quien
          administra la sección.
        </p>
      )}
    </div>
  );
}
