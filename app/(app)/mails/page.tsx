import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { withUser } from "@/lib/db";
import { redirectSeccionDeshabilitada, redirectSesionInvalida } from "@/lib/redirects";
import { MailsCliente } from "./mails-cliente";
import type { Disparador, EnvioFila, EstadoEnvio, Plantilla, Tanda } from "./tipos";

const ESTADOS: EstadoEnvio[] = ["pendiente", "enviando", "enviado", "simulado", "fallido", "cancelado"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function MailsPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; tanda?: string; q?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const params = await searchParams;
  const estado = ESTADOS.includes(params.estado as EstadoEnvio) ? (params.estado as EstadoEnvio) : null;
  const tanda = params.tanda && UUID.test(params.tanda) ? params.tanda : null;
  const q = (params.q ?? "").trim().slice(0, 80);
  const patron = q ? `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;

  const datos = await withUser(session.user.id, async (tx) => {
    const [org] = await tx<[{ habilitado: boolean; editor: boolean }?]>`
      select
        seccion_visible(mails_habilitado, secciones_solo_admin, 'mails') and tengo_permiso('mails') as habilitado,
        tengo_permiso('mails', 'editor') as editor
      from organizacion where id = mi_organizacion_id()
    `;
    if (!org) redirectSesionInvalida();
    if (!org.habilitado) return null;

    const [plantillas, tandas, envios, disparadores, carreras, programas, anios, seminarios] = await Promise.all([
      tx<Plantilla[]>`
        select p.id, p.modulo, p.clave, p.nombre, p.asunto, p.cuerpo, p.version, p.activa,
               p.actualizada_en::text, u.nombre as actualizada_por
        from mail_plantilla p
        left join usuario u on u.id = p.actualizada_por
        where p.organizacion_id = mi_organizacion_id()
        order by p.activa desc, p.modulo, p.nombre
      `,
      tx<Tanda[]>`
        select t.id, t.descripcion, t.modulo, p.nombre as plantilla, u.nombre as creada_por,
               t.creada_en::text, t.total,
               count(e.id) filter (where e.estado in ('enviado', 'simulado'))::int as enviados,
               count(e.id) filter (where e.estado in ('pendiente', 'enviando'))::int as pendientes,
               count(e.id) filter (where e.estado = 'fallido')::int as fallidos,
               count(e.id) filter (where e.estado = 'cancelado')::int as cancelados
        from mail_tanda t
        left join mail_plantilla p on p.id = t.plantilla_id
        left join usuario u on u.id = t.creada_por
        left join mail_envio e on e.tanda_id = t.id
        where t.organizacion_id = mi_organizacion_id()
        group by t.id, p.nombre, u.nombre
        order by t.creada_en desc
        limit 30
      `,
      tx<EnvioFila[]>`
        select e.id, e.destinatario, e.asunto, e.estado, e.motivo, e.modulo, e.tanda_id,
               e.creado_en::text, e.enviado_en::text, p.nombre as plantilla,
               case when s.id is null then null else s.apellido || ', ' || s.nombre end as alumno
        from mail_envio e
        left join mail_plantilla p on p.id = e.plantilla_id
        left join estudiante s on s.id = e.estudiante_id
        where e.organizacion_id = mi_organizacion_id()
          ${estado ? tx`and e.estado = ${estado}` : tx``}
          ${tanda ? tx`and e.tanda_id = ${tanda}` : tx``}
          ${patron ? tx`and (e.destinatario ilike ${patron} or e.asunto ilike ${patron} or s.apellido ilike ${patron} or s.dni like ${patron})` : tx``}
        order by e.creado_en desc
        limit 300
      `,
      tx<Disparador[]>`
        select evento, plantilla_id, activo from mail_disparador
        where organizacion_id = mi_organizacion_id()
      `,
      tx<{ carrera: string }[]>`
        select distinct carrera from estudiante
        where organizacion_id = mi_organizacion_id() and carrera is not null and carrera <> ''
        order by carrera
      `,
      // Solo si la persona además ve Becas (RLS): si no, vuelve vacío y el
      // filtro por beca no aparece.
      tx<{ id: string; nombre: string }[]>`
        select id, nombre from beca_programa
        where organizacion_id = mi_organizacion_id() and activo
        order by nombre
      `,
      tx<{ anio: number }[]>`
        select distinct anio from beca_asignacion
        where organizacion_id = mi_organizacion_id()
        order by anio desc
      `,
      // Igual que las becas: solo si la persona ve Seminario.
      tx<{ id: string; nombre: string; comisiones: { id: string; nombre: string }[] }[]>`
        select e.id, e.nombre,
               coalesce((select json_agg(json_build_object('id', c.id, 'nombre', c.nombre) order by c.nombre)
                         from seminario_comision c where c.edicion_id = e.id), '[]') as comisiones
        from seminario_edicion e
        where e.organizacion_id = mi_organizacion_id()
        order by e.anio desc, e.creada_en desc
      `,
    ]);

    return {
      puedeEditar: org.editor,
      plantillas: [...plantillas],
      tandas: [...tandas],
      envios: [...envios],
      disparadores: [...disparadores],
      carreras: carreras.map((c) => c.carrera),
      programas: [...programas],
      anios: anios.map((a) => a.anio),
      seminarios: [...seminarios],
    };
  });

  if (!datos) redirectSeccionDeshabilitada();

  const proveedor = process.env.MAIL_PROVEEDOR === "graph" || process.env.MAIL_PROVEEDOR === "smtp"
    ? process.env.MAIL_PROVEEDOR
    : "prueba";

  return (
    <MailsCliente
      {...datos}
      filtros={{ estado, tanda, q }}
      proveedor={proveedor}
      desvio={!!process.env.MAIL_DESVIAR_A?.trim()}
      remitente={process.env.MAIL_REMITENTE ?? null}
      miEmail={session.user.email ?? ""}
    />
  );
}
