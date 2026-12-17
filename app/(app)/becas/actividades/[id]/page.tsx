import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { withUser } from "@/lib/db";
import { redirectSeccionDeshabilitada, redirectSesionInvalida } from "@/lib/redirects";
import type { AsistenciaFila, RechazoFila } from "@/lib/becas/asistencia";
import { PanelAsistencia } from "./panel-asistencia";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Pantalla de quien coordina una actividad: pensada para abrirla desde el
// celular en el lugar (pedir asistencia toma la ubicación de este aparato).
export default async function ActividadPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const datos = await withUser(session.user.id, async (tx) => {
    const [org] = await tx<[{ habilitado: boolean; editor: boolean }?]>`
      select
        seccion_visible(becas_habilitado, secciones_solo_admin, 'becas') and tengo_permiso('becas') as habilitado,
        tengo_permiso('becas', 'editor') as editor
      from organizacion where id = mi_organizacion_id()
    `;
    if (!org) redirectSesionInvalida();
    if (!org.habilitado) return null;

    const [actividad] = await tx<
      [
        | {
            id: string;
            nombre: string;
            fecha: string;
            lugar: string | null;
            notas: string | null;
            radio_m: number;
            codigo: string | null;
            restante_ms: number | null;
          }
        | undefined,
      ]
    >`
      select id, nombre, fecha::text, lugar, notas, radio_m,
             case when codigo_vence_en > now() then codigo end as codigo,
             -- Lo que falta, no la hora de vencimiento: así la cuenta
             -- regresiva no depende de que el celular tenga bien la hora.
             case when codigo_vence_en > now()
               then (extract(epoch from codigo_vence_en - now()) * 1000)::float8 end as restante_ms
      from beca_actividad
      where id = ${id} and organizacion_id = mi_organizacion_id()
    `;
    if (!actividad) return undefined;

    const [presentes, rechazos, estudiantes] = await Promise.all([
      tx<AsistenciaFila[]>`
        select s.estudiante_id, e.apellido, e.nombre, e.dni, s.modo,
               (extract(epoch from s.registrada_en) * 1000)::float8 as registrada_ms, s.distancia_m, u.nombre as marcada_por_nombre
        from beca_asistencia s
        join estudiante e on e.id = s.estudiante_id
        left join usuario u on u.id = s.marcada_por
        where s.actividad_id = ${id}
        order by s.registrada_en desc
      `,
      tx<RechazoFila[]>`
        select r.id, r.dni, r.motivo, r.distancia_m, r.precision_m,
               (extract(epoch from r.creado_en) * 1000)::float8 as creado_ms,
               (select case when e.nombre = '' then e.apellido else e.apellido || ', ' || e.nombre end
                  from estudiante e
                 where e.organizacion_id = mi_organizacion_id() and e.dni = r.dni) as estudiante
        from beca_asistencia_rechazo r
        where r.actividad_id = ${id}
        order by r.creado_en desc
        limit 200
      `,
      tx<{ id: string; dni: string; apellido: string; nombre: string }[]>`
        select id, dni, apellido, nombre from estudiante
        where organizacion_id = mi_organizacion_id()
        order by apellido, nombre
      `,
    ]);

    return {
      actividad,
      presentes: [...presentes],
      rechazos: [...rechazos],
      estudiantes: [...estudiantes],
      puedeEditar: org.editor,
    };
  });

  if (datos === null) redirectSeccionDeshabilitada();
  if (!datos) notFound();

  return <PanelAsistencia {...datos} />;
}
