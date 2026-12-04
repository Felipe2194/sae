import { redirect } from "next/navigation";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Megaphone } from "lucide-react";
import { auth } from "@/auth";
import { withUser } from "@/lib/db";
import { redirectSesionInvalida } from "@/lib/redirects";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { TareaFila } from "./tarea-fila";
import { AccesosCard } from "./accesos-card";
import { BitacoraCard } from "./bitacora-card";
import { BlocNotasCard } from "./bloc-notas-card";
import { CumpleanosBanner } from "./cumpleanos-banner";
import { BitacoraEquipoCard } from "./bitacora-equipo-card";
import { MisTareasHoy } from "./mis-tareas-hoy";
import { VisitasCard, type VisitaHoyRow } from "./visitas-card";
import { AgendaCard } from "./agenda-card";
import { listarEventosCalendar, type EventoLeido } from "@/lib/google/calendar";
import { AvisoMotivo } from "@/components/features/aviso-motivo";

// ── Helpers ───────────────────────────────────────────────────────────────────

// Hora actual en la zona horaria de la organización — el servidor (Vercel)
// corre en UTC, así que new Date().getHours() saludaba con 3 h de desfase.
function horaEn(zonaHoraria: string): number {
  const h = new Intl.DateTimeFormat("es-AR", {
    timeZone: zonaHoraria,
    hour: "numeric",
    hourCycle: "h23",
  }).format(new Date());
  return Number(h);
}

function saludo(h: number): { texto: string; emoji: string } {
  if (h < 6) return { texto: "Buenas noches", emoji: "🌙" };
  if (h < 9) return { texto: "Buenos días", emoji: "🌅" };
  if (h < 12) return { texto: "Buenos días", emoji: "☀️" };
  if (h < 17) return { texto: "Buenas tardes", emoji: "🌤️" };
  if (h < 20) return { texto: "Buenas tardes", emoji: "🌇" };
  return { texto: "Buenas noches", emoji: "🌙" };
}

function formatFechaRelativaCorta(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "recién";
  if (mins < 60) return `hace ${mins} min`;
  const hs = Math.floor(mins / 60);
  if (hs < 24) return `hace ${hs} h`;
  const dias = Math.floor(hs / 24);
  return `hace ${dias} d`;
}

function fechaLarga(zonaHoraria: string): string {
  const s = new Intl.DateTimeFormat("es-AR", {
    timeZone: zonaHoraria,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function fechaRelativa(fechaISO: string, hoyISO: string): string {
  const diff = Math.round(
    (new Date(fechaISO + "T00:00:00").getTime() -
      new Date(hoyISO + "T00:00:00").getTime()) /
      86400000,
  );
  if (diff < 0)
    return `hace ${Math.abs(diff)} ${Math.abs(diff) === 1 ? "día" : "días"}`;
  if (diff === 0) return "hoy";
  if (diff === 1) return "mañana";
  if (diff < 7) return `en ${diff} días`;
  return new Date(fechaISO + "T00:00:00").toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
  });
}

const PALETTE = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
];

function colorParaNombre(nombre: string, todos: string[]): string {
  const sorted = [...todos].sort();
  const idx = sorted.indexOf(nombre);
  return PALETTE[idx % PALETTE.length];
}

function iniciales(nombre: string): string {
  const p = nombre.trim().split(/\s+/);
  if (p.length === 1) return p[0].slice(0, 2).toUpperCase();
  return (p[0][0] + p[p.length - 1][0]).toUpperCase();
}

// ── Tipos ─────────────────────────────────────────────────────────────────────

type TareaRow = {
  id: string;
  titulo: string;
  estado: string;
  prioridad: string;
  tipo: string;
  fecha_vencimiento: string | null;
  area_color: string | null;
  area_nombre: string | null;
  para_todos: boolean;
  creada_por_nombre: string | null;
};

type PersonaRow = { nombre: string; avatar_color: string | null };

type AccesoRow = { id: string; etiqueta: string; url: string };

type BitacoraHoyRow = {
  hecho: string | null;
  pendiente: string | null;
  observaciones: string | null;
};

type BitacoraEquipoRow = {
  nombre: string;
  avatar_color: string | null;
  hecho: string | null;
  pendiente: string | null;
  observaciones: string | null;
  hora: string;
  guardada_automaticamente: boolean;
  dia: string;
};

type NovedadRow = {
  contenido: string;
  area_nombre: string;
  area_color: string;
  autor_nombre: string;
  creada_en: string;
};

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function HoyPage({
  searchParams,
}: {
  searchParams: Promise<{ motivo?: string }>;
}) {
  const { motivo } = await searchParams;
  const session = await auth();
  if (!session?.user) redirect("/login");

  const rol = (session.user as { rol: string }).rol;
  const canManage = rol === "administrador";
  const hoyISO = new Date().toISOString().slice(0, 10);

  const {
    tareas,
    enOficina,
    accesos,
    bitacoraHoy,
    bitacoraEquipo,
    prefillHecho,
    bitacoraCerrada,
    bitacoraCierre,
    blocNotas,
    novedad,
    cumpleaneros,
    tableroHabilitado,
    miNombre,
    zonaHoraria,
    visitasHabilitado,
    agenda,
    visitas,
    hoyVisitas,
    mananaVisitas,
  } = await withUser(session.user.id, async (tx) => {
    // mi_nombre de la base y no de la sesión: si se cambió en /perfil, la
    // sesión lo sigue teniendo viejo por un rato.
    const [org] = await tx<
      [
        {
          tablero_habilitado: boolean;
          visitas_habilitado: boolean;
          calendario_habilitado: boolean;
          google_calendar_id: string | null;
          zona_horaria: string;
          dia_desde: Date;
          dia_hasta: Date;
          mi_nombre: string;
          cumpleaneros: { id: string; nombre: string }[] | null;
        },
      ]
    >`
      select
        seccion_visible(tablero_habilitado, secciones_solo_admin, 'tablero') as tablero_habilitado,
        seccion_visible(visitas_habilitado, secciones_solo_admin, 'visitas') as visitas_habilitado,
        seccion_visible(calendario_habilitado, secciones_solo_admin, 'calendario') as calendario_habilitado,
        google_calendar_id, zona_horaria,
        -- Medianoche de hoy y de mañana en la zona horaria de la
        -- organización (withUser la fija por transacción): el rango de la
        -- agenda del día, sin depender de la zona del servidor.
        current_date::timestamptz as dia_desde,
        (current_date + 1)::timestamptz as dia_hasta,
        (select nombre from usuario where id = mi_usuario_id()) as mi_nombre,
        -- Quiénes cumplen años hoy (059_cumpleanos.sql). El 29/2 se festeja
        -- el 28/2 los años que no son bisiestos.
        (
          select json_agg(json_build_object('id', u.id, 'nombre', u.nombre) order by u.nombre)
          from usuario u
          where u.organizacion_id = mi_organizacion_id()
            and u.estado = 'activo' and not u.oculto
            and not u.es_cuenta_generica
            and u.cumple_mes = extract(month from current_date)
            and (
              u.cumple_dia = extract(day from current_date)
              or (
                u.cumple_mes = 2 and u.cumple_dia = 29
                and extract(day from current_date) = 28
                and extract(day from (current_date + 1)) = 1
              )
            )
        ) as cumpleaneros
      from organizacion where id = mi_organizacion_id()
    `;
    // session.user.id no resuelve a ningún usuario/organización real (sesión
    // vieja de una cuenta borrada, o base de datos reseteada sin recargar la
    // sesión) — es una sesión inválida, no un caso de "organización sin
    // configurar" como en app/(app)/layout.tsx.
    if (!org) redirectSesionInvalida();

    // Visitas de hoy y mañana (solo si la sección está visible). Antes de
    // leerlas, las que ya cerraron su día sin confirmar pasan solas a
    // Realizado (ver 051_visitas_auto_realizadas.sql). Va aparte del
    // Promise.all de abajo porque tiene que correr antes que el select.
    let visitas: VisitaHoyRow[] = [];
    let hoyVisitas = hoyISO;
    let mananaVisitas = hoyISO;
    if (org.visitas_habilitado) {
      const [, filas, [dias]] = await Promise.all([
        tx`select marcar_visitas_realizadas()`,
        tx<VisitaHoyRow[]>`
          select
            v.id, v.fecha::text, c.nombre as colegio_nombre, c.ciudad,
            v.hora_inicio::text, v.hora_fin::text,
            v.tipo::text as tipo, v.estado::text as estado,
            coalesce(
              (
                select json_agg(
                  json_build_object('id', u.id, 'nombre', u.nombre, 'avatar_color', u.avatar_color)
                  order by u.nombre
                )
                from visita_integrante vi
                join usuario u on u.id = vi.usuario_id
                where vi.visita_id = v.id
              ),
              '[]'
            ) as integrantes
          from visita_colegio v
          join colegio c on c.id = v.colegio_id
          where v.organizacion_id = mi_organizacion_id()
            and v.fecha between current_date and current_date + 1
          order by v.fecha asc, v.hora_inicio asc nulls last
        `,
        // current_date en la zona horaria de la organización (withUser), no
        // la del servidor — la misma "hoy" que usa el filtro de arriba.
        tx<[{ hoy: string; manana: string }]>`
          select current_date::text as hoy, (current_date + 1)::text as manana
        `,
      ]);
      visitas = [...filas];
      hoyVisitas = dias.hoy;
      mananaVisitas = dias.manana;
    }

    // Ninguna de estas queries depende del resultado de otra — van todas
    // juntas en Promise.all para que postgres.js las pipelinee en un solo
    // round-trip de red (esta página es la que más se visita, y contra una
    // base remota cada round-trip se nota al navegar). La primera cierra las
    // bitácoras cuyo turno ya terminó (ver 057_bitacora_cierre_por_turno.sql):
    // en un pipeline Postgres las ejecuta en orden, así que las de bitácora
    // de más abajo ya ven lo que guardó.
    const [
      ,
      tareas,
      enOficina,
      accesos,
      [novedad],
      [bitacoraHoy],
      bitacoraEquipo,
      [bitacoraEstado],
      [blocNotasRow],
    ] = await Promise.all([
      tx`select cerrar_bitacoras_vencidas()`,
      tx<TareaRow[]>`
        select
          t.id,
          t.titulo,
          t.estado::text,
          t.prioridad::text,
          t.tipo::text,
          t.fecha_vencimiento::text,
          a.color as area_color,
          a.nombre as area_nombre,
          t.para_todos,
          (select uc.nombre from usuario uc where uc.id = t.creada_por) as creada_por_nombre
        from tarea t
        left join area a on a.id = t.area_id
        where (
            t.responsable_id = mi_usuario_id()
            or exists (select 1 from tarea_asignado ta where ta.tarea_id = t.id and ta.usuario_id = mi_usuario_id())
            or t.para_todos = true
          )
          and t.estado != 'hecha'
          and t.archivada = false
          and t.activa = true
        order by t.fecha_vencimiento asc nulls last, t.orden asc
      `,

      // "En la oficina ahora": excluye a quien marcó ausencia o cambio de
      // turno hoy — si es cambio, se suma más abajo a quien lo cubre en vez
      // de a quien tenía el turno original. Es un reemplazo puntual: el
      // turno fijo (tabla turno) no se toca, mañana vuelve a figurar la
      // persona de siempre.
      tx<PersonaRow[]>`
        with turno_activo as (
          select t.usuario_id
          from turno t
          where t.organizacion_id = mi_organizacion_id()
            and t.dia_semana = (extract(isodow from current_date)::int - 1)
            and t.hora_inicio <= current_time
            and t.hora_fin    >  current_time
            and t.vigente_desde <= current_date
            and (t.vigente_hasta is null or t.vigente_hasta >= current_date)
        )
        select u.nombre, u.avatar_color
        from turno_activo ta
        join usuario u on u.id = ta.usuario_id
        where u.estado = 'activo'
          and not exists (
          select 1 from excepcion_turno e
          where e.usuario_id = ta.usuario_id
            and e.tipo in ('ausencia', 'cambio')
            and e.fecha = current_date
        )
        union
        select ur.nombre, ur.avatar_color
        from turno_activo ta
        join excepcion_turno e
          on e.usuario_id = ta.usuario_id and e.tipo = 'cambio' and e.fecha = current_date
        join usuario ur on ur.id = e.usuario_reemplazo_id
        order by nombre asc
      `,

      tx<AccesoRow[]>`
        select id, etiqueta, url
        from acceso_rapido
        where organizacion_id = mi_organizacion_id()
          and area_id is null
          and viaje_id is null
        order by orden asc
      `,

      // Última novedad de cualquier área — banner discreto para que no haga
      // falta entrar a cada área a ver si hay algo nuevo.
      tx<NovedadRow[]>`
        select
          n.contenido,
          a.nombre  as area_nombre,
          a.color   as area_color,
          u.nombre  as autor_nombre,
          n.creada_en::text
        from nota_area n
        join area    a on a.id = n.area_id
        join usuario u on u.id = n.autor_id
        where a.organizacion_id = mi_organizacion_id()
        order by n.creada_en desc
        limit 1
      `,

      tx<BitacoraHoyRow[]>`
        select hecho, pendiente, observaciones
        from bitacora_diaria
        where usuario_id = mi_usuario_id() and fecha = current_date
      `,

      // Bitácora del resto del equipo — para que el turno siguiente vea acá
      // qué se hizo y qué quedó pendiente en vez de por WhatsApp. Hoy y el
      // último día anterior con algo cargado: el turno mañana lee lo que
      // dejó la tarde de ayer (o del viernes, un lunes). La propia no se
      // repite (la de hoy ya está arriba, en bitacoraHoy). Las vacías (quien
      // borró todo a propósito) no se muestran.
      // Del día anterior se saca la de un turno en cuanto ese mismo turno
      // arrancó hoy (mañana desde las 8, tarde desde las 14): a media mañana
      // se ve la tarde de ayer pero ya no la mañana de ayer, y a la tarde
      // solo lo de hoy. El turno sale de bitacora_hora_cierre (057): cierre
      // 13:00 = turno mañana.
      tx<BitacoraEquipoRow[]>`
        with anterior as (
          select max(fecha) as fecha
          from bitacora_diaria
          where organizacion_id = mi_organizacion_id()
            and fecha < current_date
            and coalesce(hecho, pendiente, observaciones) is not null
        )
        select
          u.nombre, u.avatar_color,
          b.hecho, b.pendiente, b.observaciones,
          to_char(b.creada_en, 'HH24:MI') as hora,
          b.guardada_automaticamente,
          case
            when b.fecha = current_date then 'Hoy'
            when b.fecha = current_date - 1 then 'Ayer'
            else (array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'])[extract(isodow from b.fecha)::int]
              || ' ' || to_char(b.fecha, 'DD/MM')
          end as dia
        from bitacora_diaria b
        join usuario u on u.id = b.usuario_id
        where b.organizacion_id = mi_organizacion_id()
          and (
            b.fecha = current_date
            or (
              b.fecha = (select fecha from anterior)
              and localtime < case
                when bitacora_hora_cierre(b.usuario_id, b.fecha) = time '13:00' then time '08:00'
                else time '14:00'
              end
            )
          )
          and b.usuario_id != mi_usuario_id()
          and coalesce(b.hecho, b.pendiente, b.observaciones) is not null
        order by b.fecha desc, b.creada_en asc
      `,

      // Lo precargado de "Qué hice" (tareas, subtareas y comentarios de hoy)
      // y a qué hora cierra la bitácora propia según el turno de hoy en el
      // cronograma — ver 057_bitacora_cierre_por_turno.sql.
      tx<[{ precargado: string | null; cerrada: boolean; cierre: string }]>`
        select
          bitacora_texto_precargado(mi_usuario_id(), current_date) as precargado,
          bitacora_cerrada(mi_usuario_id(), current_date) as cerrada,
          to_char(bitacora_hora_cierre(mi_usuario_id(), current_date), 'HH24:MI') as cierre
      `,

      // Administradores (salvo superadmin) usan un bloc de notas personal en
      // vez de la bitácora — ver 058_bloc_notas_admin.sql.
      tx<[{ usa: boolean; contenido: string | null }]>`
        select
          usa_bloc_notas(mi_usuario_id()) as usa,
          (select contenido from bloc_notas where usuario_id = mi_usuario_id()) as contenido
      `,
    ]);

    return {
      tareas: [...tareas],
      enOficina: [...enOficina],
      accesos: [...accesos],
      bitacoraHoy: bitacoraHoy ?? null,
      bitacoraEquipo: [...bitacoraEquipo],
      prefillHecho: bitacoraEstado.precargado ?? "",
      bitacoraCerrada: bitacoraEstado.cerrada,
      bitacoraCierre: bitacoraEstado.cierre,
      // null = usa la bitácora; string (aunque sea "") = usa el bloc.
      blocNotas: blocNotasRow.usa ? (blocNotasRow.contenido ?? "") : null,
      novedad: novedad ?? null,
      cumpleaneros: org.cumpleaneros ?? [],
      tableroHabilitado: org.tablero_habilitado,
      miNombre: org.mi_nombre,
      zonaHoraria: org.zona_horaria,
      visitasHabilitado: org.visitas_habilitado,
      agenda: org.calendario_habilitado
        ? {
            calendarId:
              org.google_calendar_id ?? process.env.GOOGLE_CALENDAR_ID ?? null,
            zonaHoraria: org.zona_horaria,
            desde: org.dia_desde.toISOString(),
            hasta: org.dia_hasta.toISOString(),
          }
        : null,
      visitas,
      hoyVisitas,
      mananaVisitas,
    };
  });

  // Agenda del día desde Google Calendar — fuera de withUser para no
  // retener la conexión a la base mientras se espera a Google (la lectura
  // se cachea 5 min, ver listarEventosCalendar). Si falla, /hoy se muestra
  // igual y la tarjeta avisa; nunca rompe la página.
  let eventosHoy: EventoLeido[] | null = null;
  let errorAgenda: string | null = null;
  if (agenda) {
    try {
      eventosHoy = await listarEventosCalendar(
        agenda.calendarId,
        agenda.desde,
        agenda.hasta,
      );
    } catch {
      errorAgenda = "No se pudo leer el Google Calendar ahora.";
    }
  }

  // Clasificar tareas
  const vencidas = tareas.filter(
    (t) => t.fecha_vencimiento !== null && t.fecha_vencimiento < hoyISO,
  );
  const paraHoy = tareas.filter(
    (t) =>
      t.estado === "en_progreso" ||
      t.fecha_vencimiento === hoyISO ||
      (t.fecha_vencimiento === null && vencidas.every((v) => v.id !== t.id)),
  );
  const proximas = tareas.filter(
    (t) =>
      t.fecha_vencimiento !== null &&
      t.fecha_vencimiento > hoyISO &&
      t.estado !== "en_progreso",
  );

  const nombresPaleta = enOficina.map((p) => p.nombre);

  const subtituloHoy =
    paraHoy.length === 0 && vencidas.length === 0
      ? "Estás al día por hoy."
      : vencidas.length > 0
        ? `${vencidas.length} tarea${vencidas.length > 1 ? "s" : ""} vencida${vencidas.length > 1 ? "s" : ""} — revisalas.`
        : `${paraHoy.length} tarea${paraHoy.length > 1 ? "s" : ""} para completar hoy.`;

  const { texto: textoSaludo, emoji: emojiSaludo } = saludo(
    horaEn(zonaHoraria),
  );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <AvisoMotivo motivo={motivo} />
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground text-sm">
          {fechaLarga(zonaHoraria)}
        </p>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <span aria-hidden className="text-2xl leading-none">
            {emojiSaludo}
          </span>
          {textoSaludo},{" "}
          {/* .gorro-navidad: en temporada le pone un gorro de Papá Noel
              (ver globals.css). */}
          <span className="gorro-navidad">
            {(miNombre ?? session.user.name).split(" ")[0]}
          </span>
        </h1>
        <p
          className={`text-sm ${vencidas.length > 0 ? "text-destructive font-medium" : "text-muted-foreground"}`}
        >
          {subtituloHoy}
        </p>
      </div>

      {/* ── Cumpleaños de hoy ── */}
      {cumpleaneros.length > 0 && (
        <CumpleanosBanner
          cumpleaneros={cumpleaneros}
          miId={session.user.id}
        />
      )}

      {/* ── Última novedad ────────────────────────────────────────────────── */}
      {novedad && (
        <div
          className="flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm"
          style={{ borderLeftColor: novedad.area_color, borderLeftWidth: 3 }}
        >
          <Megaphone className="text-muted-foreground mt-0.5 size-4 shrink-0" />
          <p className="min-w-0 flex-1">
            <span className="font-medium">{novedad.area_nombre}</span>
            <span className="text-muted-foreground">
              {" "}
              · {novedad.autor_nombre}{" "}
            </span>
            <span className="text-muted-foreground text-xs">
              ({formatFechaRelativaCorta(novedad.creada_en)})
            </span>
            <br />
            <span className="text-muted-foreground">{novedad.contenido}</span>
          </p>
        </div>
      )}

      {/* ── Body 2-col ─────────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[1fr_320px]">
        {/* ── Columna izquierda ─────────────────────────────────────────────── */}
        <div className="flex flex-col gap-4">
          {/* Vencidas */}
          {vencidas.length > 0 && (
            <Card className="border-destructive/40 bg-destructive/5">
              <CardHeader className="px-4 pt-4 pb-2">
                <CardTitle className="text-destructive flex items-center gap-2 text-sm font-semibold">
                  <AlertCircle className="size-4" />
                  Vencidas
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-destructive/10 divide-y px-4 pb-3">
                {vencidas.map((t) => (
                  <TareaFila
                    key={t.id}
                    id={t.id}
                    titulo={t.titulo}
                    estado={t.estado}
                    prioridad={t.prioridad}
                    tipo={t.tipo}
                    areaNombre={t.area_nombre}
                    fecha={t.fecha_vencimiento}
                    fechaRelativa={
                      t.fecha_vencimiento
                        ? fechaRelativa(t.fecha_vencimiento, hoyISO)
                        : null
                    }
                    paraTodos={t.para_todos}
                    creadaPor={t.creada_por_nombre}
                    vencida
                  />
                ))}
              </CardContent>
            </Card>
          )}

          {/* Mis tareas de hoy */}
          <Card>
            <CardHeader className="px-4 pt-4 pb-2">
              <CardTitle className="flex items-center justify-between text-sm font-semibold">
                Mis tareas de hoy
                {paraHoy.length > 0 && (
                  <Badge variant="outline">{paraHoy.length}</Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-3">
              {paraHoy.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center">
                  <CheckCircle2 className="size-8 text-green-500 opacity-60" />
                  <p className="text-muted-foreground text-sm">
                    No tenés nada pendiente para hoy.
                  </p>
                  {tableroHabilitado && (
                    <Button
                      variant="outline"
                      size="sm"
                      nativeButton={false}
                      render={<Link href="/tablero" />}
                    >
                      Ver tablero completo
                    </Button>
                  )}
                </div>
              ) : (
                // Paginada de a pocas (ver MisTareasHoy): con muchas tareas
                // para hoy esta card ocupaba casi toda la columna izquierda y
                // tapaba al resto de las tarjetas.
                <MisTareasHoy
                  tareas={paraHoy.map((t) => ({
                    id: t.id,
                    titulo: t.titulo,
                    estado: t.estado,
                    prioridad: t.prioridad,
                    tipo: t.tipo,
                    areaNombre: t.area_nombre,
                    fecha: t.fecha_vencimiento,
                    fechaRelativa: t.fecha_vencimiento
                      ? fechaRelativa(t.fecha_vencimiento, hoyISO)
                      : null,
                    paraTodos: t.para_todos,
                    creadaPor: t.creada_por_nombre,
                  }))}
                />
              )}
            </CardContent>
          </Card>

          {/* Visitas de hoy y mañana */}
          {visitasHabilitado && (
            <VisitasCard
              visitas={visitas}
              hoy={hoyVisitas}
              manana={mananaVisitas}
            />
          )}

          {/* En la oficina ahora. Accesos rápidos vive en la columna derecha,
              donde puede crecer a lo alto. La música vive en un reproductor
              global (ver components/features/music-player.tsx). */}
          <Card>
            <CardHeader className="px-4 pt-4 pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <span
                  className={`size-2 rounded-full ${enOficina.length > 0 ? "bg-green-500" : "bg-muted-foreground/40"}`}
                />
                En la oficina
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              {enOficina.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  Fuera del horario de oficina.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {enOficina.map((p) => (
                      <Avatar key={p.nombre} className="size-8">
                        <AvatarFallback
                          className="text-[11px] font-semibold text-white"
                          style={{
                            // El color que cada quien eligió en /perfil;
                            // la paleta queda solo para quien no eligió.
                            backgroundColor:
                              p.avatar_color ??
                              colorParaNombre(p.nombre, nombresPaleta),
                          }}
                        >
                          {iniciales(p.nombre)}
                        </AvatarFallback>
                      </Avatar>
                    ))}
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {enOficina.map((p) => p.nombre.split(" ")[0]).join(", ")}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Bitácora del resto del equipo, hoy — para el handoff entre
              turnos. Va debajo de "En la oficina", con el ancho de la
              columna principal, para que se lea cómoda. */}
          <BitacoraEquipoCard entradas={bitacoraEquipo} />

          {/* Próximamente */}
          {proximas.length > 0 && (
            <Collapsible defaultOpen={proximas.length <= 5}>
              <Card>
                <CollapsibleTrigger
                  nativeButton={false}
                  render={
                    <CardHeader className="cursor-pointer px-4 pt-4 pb-2 select-none" />
                  }
                >
                  <CardTitle className="flex items-center justify-between text-sm font-semibold">
                    Próximamente
                    <Badge variant="outline">{proximas.length}</Badge>
                  </CardTitle>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <CardContent className="divide-y px-4 pb-3">
                    {proximas.map((t) => (
                      <TareaFila
                        key={t.id}
                        id={t.id}
                        titulo={t.titulo}
                        estado={t.estado}
                        prioridad={t.prioridad}
                        tipo={t.tipo}
                        areaNombre={t.area_nombre}
                        fecha={t.fecha_vencimiento}
                        fechaRelativa={
                          t.fecha_vencimiento
                            ? fechaRelativa(t.fecha_vencimiento, hoyISO)
                            : null
                        }
                        paraTodos={t.para_todos}
                    creadaPor={t.creada_por_nombre}
                        vencida={false}
                      />
                    ))}
                  </CardContent>
                </CollapsibleContent>
              </Card>
            </Collapsible>
          )}
        </div>

        {/* ── Columna derecha ───────────────────────────────────────────────── */}
        <div className="flex flex-col gap-4">
          {/* Agenda de hoy (Google Calendar) — vistazo rápido del día */}
          {agenda && (
            <AgendaCard
              eventos={eventosHoy}
              zonaHoraria={agenda.zonaHoraria}
              error={errorAgenda}
            />
          )}

          {/* Bitácora del día — o, para administradores (salvo el
              superadmin), un bloc de notas personal: no hacen tareas del día
              a día como para llevar bitácora (ver 058_bloc_notas_admin.sql).
              La Bitácora del equipo la ven igual. */}
          {blocNotas !== null ? (
            <BlocNotasCard contenido={blocNotas} usuarioId={session.user.id} />
          ) : (
            <div id="bitacora" className="scroll-mt-4">
              <BitacoraCard
                bitacoraHoy={bitacoraHoy}
                prefillHecho={prefillHecho}
                cerrada={bitacoraCerrada}
                cierre={bitacoraCierre}
              />
            </div>
          )}

          {/* Accesos rápidos: al costado para que la lista crezca a lo alto */}
          <AccesosCard accesos={accesos} canManage={canManage} />
        </div>
      </div>
    </div>
  );
}
