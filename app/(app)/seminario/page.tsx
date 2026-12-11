import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { withUser } from "@/lib/db";
import { redirectSeccionDeshabilitada, redirectSesionInvalida } from "@/lib/redirects";
import { cargarEdicion } from "@/lib/seminario/cargar";
import { SeminarioCliente } from "./seminario-cliente";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SeminarioPage({
  searchParams,
}: {
  searchParams: Promise<{ edicion?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const params = await searchParams;

  const datos = await withUser(session.user.id, async (tx) => {
    const [org] = await tx<[{ habilitado: boolean; editor: boolean; lector: boolean; anio_actual: number }?]>`
      select
        seccion_visible(seminario_habilitado, secciones_solo_admin, 'seminario') and veo_seminario() as habilitado,
        tengo_permiso('seminario', 'editor') as editor,
        tengo_permiso('seminario') as lector,
        extract(year from current_date)::int as anio_actual
      from organizacion where id = mi_organizacion_id()
    `;
    if (!org) redirectSesionInvalida();
    if (!org.habilitado) return null;

    const ediciones = await tx<{ id: string; nombre: string; anio: number; activa: boolean }[]>`
      select id, nombre, anio, activa from seminario_edicion
      where organizacion_id = mi_organizacion_id()
      order by anio desc, creada_en desc
    `;
    const pedida = UUID.test(params.edicion ?? "") ? ediciones.find((e) => e.id === params.edicion) : undefined;
    const elegida = pedida ?? ediciones.find((e) => e.activa) ?? ediciones[0];

    const [edicion, usuarios, todasMaterias, misAsignaciones] = await Promise.all([
      // Las anuladas solo las ve quien tiene el permiso (para poder restaurarlas).
      elegida ? cargarEdicion(tx, elegida.id, { incluirAnuladas: org.lector }) : null,
      org.editor
        ? tx<{ id: string; nombre: string }[]>`
            select id, nombre from usuario
            where estado = 'activo' and not oculto and not es_cuenta_generica
            order by nombre
          `
        : [],
      org.editor
        ? tx<{ id: string; nombre: string; orden: number; activa: boolean }[]>`
            select id, nombre, orden, activa from seminario_materia
            where organizacion_id = mi_organizacion_id() order by orden, nombre
          `
        : [],
      tx<{ comision_id: string; materia_id: string }[]>`
        select comision_id, materia_id from seminario_docente where usuario_id = mi_usuario_id()
      `,
    ]);

    return {
      anioActual: org.anio_actual,
      puedeEditar: org.editor,
      veTodo: org.lector,
      ediciones: [...ediciones],
      datos: edicion,
      usuarios: [...usuarios],
      todasMaterias: [...todasMaterias],
      misAsignaciones: [...misAsignaciones],
    };
  });

  if (!datos) redirectSeccionDeshabilitada();

  return <SeminarioCliente {...datos} />;
}
