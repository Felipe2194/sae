import type postgres from "postgres";
import { withUser } from "@/lib/db";
import { listarEventosCalendar } from "@/lib/google/calendar";

// Consultas de las herramientas del conector MCP (lib/mcp/servidor.ts).
// Todas corren dentro de withUser(dueño de la conexión): RLS y la zona
// horaria de la organización aplican igual que en la app, así que "hoy" es
// el hoy de la organización y la IA ve exactamente lo que esa persona ve en
// /hoy.

type Tx = postgres.TransactionSql;

export type Dia = "hoy" | "manana" | "ambos";

export function leerDia(valor: string | null, porDefecto: Dia): Dia | null {
  if (valor === null || valor === "") return porDefecto;
  const v = valor.toLowerCase().replace("ñ", "n");
  return v === "hoy" || v === "manana" || v === "ambos" ? v : null;
}

export function leerEntero(
  valor: string | null,
  porDefecto: number,
  min: number,
  max: number,
): number | null {
  if (valor === null || valor === "") return porDefecto;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

// ── Contexto ──────────────────────────────────────────────────────────────────

type Contexto = {
  usuario: { id: string; nombre: string; rol: string };
  organizacion: { nombre: string; zona_horaria: string };
  hoy: string;
  manana: string;
  ahora: string;
  secciones: { calendario: boolean; visitas: boolean };
  google_calendar_id: string | null;
};

async function leerContexto(tx: Tx): Promise<Contexto> {
  const [fila] = await tx<
    [
      {
        usuario_id: string;
        usuario_nombre: string;
        rol: string;
        org_nombre: string;
        zona_horaria: string;
        hoy: string;
        manana: string;
        ahora: string;
        calendario: boolean;
        visitas: boolean;
        google_calendar_id: string | null;
      },
    ]
  >`
    select
      u.id as usuario_id, u.nombre as usuario_nombre, u.rol::text as rol,
      o.nombre as org_nombre, o.zona_horaria,
      current_date::text as hoy,
      (current_date + 1)::text as manana,
      to_char(localtimestamp, 'YYYY-MM-DD"T"HH24:MI:SS') as ahora,
      seccion_visible(o.calendario_habilitado, o.secciones_solo_admin, 'calendario') as calendario,
      seccion_visible(o.visitas_habilitado, o.secciones_solo_admin, 'visitas') as visitas,
      o.google_calendar_id
    from usuario u
    join organizacion o on o.id = u.organizacion_id
    where u.id = mi_usuario_id()
  `;
  return {
    usuario: { id: fila.usuario_id, nombre: fila.usuario_nombre, rol: fila.rol },
    organizacion: { nombre: fila.org_nombre, zona_horaria: fila.zona_horaria },
    hoy: fila.hoy,
    manana: fila.manana,
    ahora: fila.ahora,
    secciones: { calendario: fila.calendario, visitas: fila.visitas },
    google_calendar_id: fila.google_calendar_id,
  };
}

function encabezado(ctx: Contexto) {
  return {
    usuario: { nombre: ctx.usuario.nombre, rol: ctx.usuario.rol },
    organizacion: ctx.organizacion.nombre,
    zona_horaria: ctx.organizacion.zona_horaria,
    hoy: ctx.hoy,
    manana: ctx.manana,
    hora_local: ctx.ahora,
  };
}

// ── Novedades (notas de los proyectos/áreas) ─────────────────────────────────

export type Novedad = {
  id: string;
  contenido: string;
  tipo: string;
  area: string;
  autor: string;
  creada_en: string;
};

async function consultarNovedades(
  tx: Tx,
  dias: number,
  limite: number,
): Promise<Novedad[]> {
  const filas = await tx<Novedad[]>`
    select
      n.id, n.contenido, n.tipo::text as tipo,
      a.nombre as area, u.nombre as autor,
      to_char(n.creada_en, 'YYYY-MM-DD"T"HH24:MI:SSOF') as creada_en
    from nota_area n
    join area a on a.id = n.area_id
    join usuario u on u.id = n.autor_id
    where a.organizacion_id = mi_organizacion_id()
      and n.creada_en > now() - make_interval(days => ${dias})
    order by n.creada_en desc
    limit ${limite}
  `;
  return [...filas];
}

// ── Tareas ────────────────────────────────────────────────────────────────────

export type Tarea = {
  id: string;
  titulo: string;
  descripcion: string | null;
  estado: string;
  prioridad: string;
  tipo: string;
  fecha_vencimiento: string | null;
  hora_inicio: string | null;
  area: string | null;
  para_todos: boolean;
  creada_por: string | null;
  creada_en: string;
  completada_en: string | null;
};

const COLUMNAS_TAREA = (tx: Tx) => tx`
  t.id, t.titulo,
  left(t.descripcion, 500) as descripcion,
  t.estado::text as estado, t.prioridad::text as prioridad, t.tipo::text as tipo,
  t.fecha_vencimiento::text as fecha_vencimiento,
  to_char(t.hora_inicio, 'HH24:MI') as hora_inicio,
  a.nombre as area, t.para_todos,
  (select uc.nombre from usuario uc where uc.id = t.creada_por) as creada_por,
  to_char(t.creada_en, 'YYYY-MM-DD"T"HH24:MI:SSOF') as creada_en,
  to_char(t.completada_en, 'YYYY-MM-DD"T"HH24:MI:SSOF') as completada_en
`;

// Mismo criterio que "Mis tareas" en /hoy: las que tengo como responsable,
// las que me asignaron y las "para todos".
const SON_MIAS = (tx: Tx) => tx`
  (
    t.responsable_id = mi_usuario_id()
    or exists (
      select 1 from tarea_asignado ta
      where ta.tarea_id = t.id and ta.usuario_id = mi_usuario_id()
    )
    or t.para_todos = true
  )
  and t.archivada = false
  and t.activa = true
`;

async function consultarTareas(tx: Tx, hoy: string, dias: number) {
  const [abiertas, completadas] = await Promise.all([
    tx<Tarea[]>`
      select ${COLUMNAS_TAREA(tx)}
      from tarea t
      left join area a on a.id = t.area_id
      where ${SON_MIAS(tx)} and t.estado != 'hecha'
      order by t.fecha_vencimiento asc nulls last, t.orden asc
      limit 200
    `,
    tx<Tarea[]>`
      select ${COLUMNAS_TAREA(tx)}
      from tarea t
      left join area a on a.id = t.area_id
      where ${SON_MIAS(tx)}
        and t.estado = 'hecha'
        and t.completada_en > now() - make_interval(days => ${dias})
      order by t.completada_en desc
      limit 50
    `,
  ]);

  // Misma clasificación que /hoy.
  const vencidas = abiertas.filter(
    (t) => t.fecha_vencimiento !== null && t.fecha_vencimiento < hoy,
  );
  const paraHoy = abiertas.filter(
    (t) =>
      !vencidas.includes(t) &&
      (t.estado === "en_progreso" ||
        t.fecha_vencimiento === hoy ||
        t.fecha_vencimiento === null),
  );
  const proximas = abiertas.filter(
    (t) => !vencidas.includes(t) && !paraHoy.includes(t),
  );

  return {
    vencidas,
    para_hoy: paraHoy,
    proximas,
    completadas_recientes: [...completadas],
  };
}

// ── Bitácora del día ─────────────────────────────────────────────────────────

export type EntradaBitacora = {
  autor: string;
  fecha: string;
  hecho: string | null;
  pendiente: string | null;
  observaciones: string | null;
  guardada_en: string;
  guardada_automaticamente: boolean;
};

const COLUMNAS_BITACORA = (tx: Tx) => tx`
  u.nombre as autor, b.fecha::text as fecha,
  b.hecho, b.pendiente, b.observaciones,
  to_char(b.creada_en, 'YYYY-MM-DD"T"HH24:MI:SSOF') as guardada_en,
  b.guardada_automaticamente
`;

// Sin `fecha`: lo mismo que /hoy — mi bitácora de hoy y la del resto del
// equipo de hoy más la del último día anterior con algo cargado, que se deja
// de mostrar cuando arranca ese mismo turno hoy (ver el comentario en
// app/(app)/hoy/page.tsx). Con `fecha`: todas las de ese día.
async function consultarBitacora(tx: Tx, fecha: string | null) {
  // Cierra las bitácoras cuyo turno ya terminó antes de leer, igual que
  // /hoy (057_bitacora_cierre_por_turno.sql).
  await tx`select cerrar_bitacoras_vencidas()`;

  const [[mia], equipo] = await Promise.all([
    tx<EntradaBitacora[]>`
      select ${COLUMNAS_BITACORA(tx)}
      from bitacora_diaria b
      join usuario u on u.id = b.usuario_id
      where b.usuario_id = mi_usuario_id()
        and b.fecha = coalesce(${fecha}::date, current_date)
    `,
    fecha
      ? tx<EntradaBitacora[]>`
          select ${COLUMNAS_BITACORA(tx)}
          from bitacora_diaria b
          join usuario u on u.id = b.usuario_id
          where b.organizacion_id = mi_organizacion_id()
            and b.fecha = ${fecha}::date
            and b.usuario_id != mi_usuario_id()
            and coalesce(b.hecho, b.pendiente, b.observaciones) is not null
          order by b.creada_en asc
        `
      : tx<EntradaBitacora[]>`
          with anterior as (
            select max(fecha) as fecha
            from bitacora_diaria
            where organizacion_id = mi_organizacion_id()
              and fecha < current_date
              and coalesce(hecho, pendiente, observaciones) is not null
          )
          select ${COLUMNAS_BITACORA(tx)}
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
  ]);

  return { mia: mia ?? null, equipo: [...equipo] };
}

// ── Visitas ───────────────────────────────────────────────────────────────────

export type Visita = {
  id: string;
  fecha: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  colegio: string;
  ciudad: string | null;
  tipo: string;
  estado: string;
  cant_alumnos: number | null;
  contacto: string | null;
  observaciones: string | null;
  integrantes: string[];
};

function rangoDias(ctx: Contexto, dia: Dia): [string, string] {
  if (dia === "hoy") return [ctx.hoy, ctx.hoy];
  if (dia === "manana") return [ctx.manana, ctx.manana];
  return [ctx.hoy, ctx.manana];
}

async function consultarVisitas(
  tx: Tx,
  ctx: Contexto,
  dia: Dia,
): Promise<Visita[]> {
  const [desde, hasta] = rangoDias(ctx, dia);
  // Las que ya cerraron su día sin confirmar pasan a Realizado antes de
  // leerlas, igual que en /hoy (051_visitas_auto_realizadas.sql).
  await tx`select marcar_visitas_realizadas()`;
  const filas = await tx<Visita[]>`
    select
      v.id, v.fecha::text as fecha,
      to_char(v.hora_inicio, 'HH24:MI') as hora_inicio,
      to_char(v.hora_fin, 'HH24:MI') as hora_fin,
      c.nombre as colegio, c.ciudad,
      v.tipo::text as tipo, v.estado::text as estado,
      v.cant_alumnos,
      v.contacto_nombre as contacto,
      v.observaciones,
      coalesce(
        (
          select json_agg(u.nombre order by u.nombre)
          from visita_integrante vi
          join usuario u on u.id = vi.usuario_id
          where vi.visita_id = v.id
        ),
        '[]'
      ) as integrantes
    from visita_colegio v
    join colegio c on c.id = v.colegio_id
    where v.organizacion_id = mi_organizacion_id()
      and v.fecha between ${desde}::date and ${hasta}::date
    order by v.fecha asc, v.hora_inicio asc nulls last
  `;
  return [...filas];
}

// ── Calendario (Google Calendar de la organización) ──────────────────────────

export type EventoCalendario = {
  id: string;
  titulo: string;
  inicio: string;
  fin: string;
  todo_el_dia: boolean;
};

type ResultadoCalendario =
  | { disponible: true; eventos: EventoCalendario[] }
  | { disponible: false; motivo: string };

// Medianoche de cada día en la zona de la organización, como instante.
async function limitesCalendario(tx: Tx, dia: Dia) {
  const [fila] = await tx<[{ desde: Date; hasta: Date }]>`
    select
      (current_date + ${dia === "manana" ? 1 : 0}::int)::timestamptz as desde,
      (current_date + ${dia === "hoy" ? 1 : 2}::int)::timestamptz as hasta
  `;
  return { desde: fila.desde.toISOString(), hasta: fila.hasta.toISOString() };
}

// Fuera de withUser: no retener la conexión a la base mientras se espera a
// Google (la lectura queda cacheada 5 min, ver listarEventosCalendar).
async function consultarCalendario(
  ctx: Contexto,
  rango: { desde: string; hasta: string },
): Promise<ResultadoCalendario> {
  if (!ctx.secciones.calendario) {
    return { disponible: false, motivo: "La sección Calendario no está habilitada para tu cuenta." };
  }
  const calendarId = ctx.google_calendar_id ?? process.env.GOOGLE_CALENDAR_ID ?? null;
  if (!calendarId) {
    return { disponible: false, motivo: "La organización no vinculó un Google Calendar." };
  }
  try {
    const eventos = await listarEventosCalendar(calendarId, rango.desde, rango.hasta);
    if (!eventos) {
      return { disponible: false, motivo: "El servidor no tiene configurada la lectura de Google Calendar." };
    }
    return {
      disponible: true,
      eventos: eventos.map((e) => ({
        id: e.id,
        titulo: e.titulo,
        inicio: e.inicio,
        fin: e.fin,
        todo_el_dia: e.allDay,
      })),
    };
  } catch {
    return { disponible: false, motivo: "No se pudo leer el Google Calendar ahora." };
  }
}

// ── Endpoints ─────────────────────────────────────────────────────────────────

export async function apiYo(usuarioId: string) {
  return withUser(usuarioId, async (tx) => {
    const ctx = await leerContexto(tx);
    return {
      ...encabezado(ctx),
      secciones: ctx.secciones,
    };
  });
}

export async function apiNovedades(usuarioId: string, dias: number, limite: number) {
  return withUser(usuarioId, async (tx) => {
    const ctx = await leerContexto(tx);
    return {
      ...encabezado(ctx),
      dias,
      novedades: await consultarNovedades(tx, dias, limite),
    };
  });
}

export async function apiTareas(usuarioId: string, dias: number) {
  return withUser(usuarioId, async (tx) => {
    const ctx = await leerContexto(tx);
    return {
      ...encabezado(ctx),
      ...(await consultarTareas(tx, ctx.hoy, dias)),
    };
  });
}

export async function apiBitacora(usuarioId: string, fecha: string | null) {
  return withUser(usuarioId, async (tx) => {
    const ctx = await leerContexto(tx);
    if (fecha && (fecha > ctx.hoy || fecha < restarDias(ctx.hoy, 90))) {
      return { fechaFueraDeRango: true as const };
    }
    return {
      ...encabezado(ctx),
      fecha: fecha ?? ctx.hoy,
      bitacora: await consultarBitacora(tx, fecha),
    };
  });
}

function restarDias(iso: string, dias: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

export async function apiVisitas(usuarioId: string, dia: Dia) {
  return withUser(usuarioId, async (tx) => {
    const ctx = await leerContexto(tx);
    if (!ctx.secciones.visitas) return { seccionDeshabilitada: true as const };
    return {
      ...encabezado(ctx),
      dia,
      visitas: await consultarVisitas(tx, ctx, dia),
    };
  });
}

export async function apiCalendario(usuarioId: string, dia: Dia) {
  const { ctx, rango } = await withUser(usuarioId, async (tx) => ({
    ctx: await leerContexto(tx),
    rango: await limitesCalendario(tx, dia),
  }));
  return {
    ...encabezado(ctx),
    dia,
    calendario: await consultarCalendario(ctx, rango),
  };
}

// Todo junto, para que un agente arme "qué hay hoy y mañana" con un solo
// pedido (y un solo uso del límite por hora).
export async function apiResumen(usuarioId: string) {
  const { ctx, rango, novedades, tareas, bitacora, visitas } = await withUser(
    usuarioId,
    async (tx) => {
      const ctx = await leerContexto(tx);
      const [rango, novedades, tareas, bitacora, visitas] = await Promise.all([
        limitesCalendario(tx, "ambos"),
        consultarNovedades(tx, 7, 10),
        consultarTareas(tx, ctx.hoy, 7),
        consultarBitacora(tx, null),
        ctx.secciones.visitas ? consultarVisitas(tx, ctx, "ambos") : null,
      ]);
      return { ctx, rango, novedades, tareas, bitacora, visitas };
    },
  );

  return {
    ...encabezado(ctx),
    novedades,
    tareas,
    bitacora,
    visitas:
      visitas === null
        ? { disponible: false, motivo: "La sección Visitas no está habilitada para tu cuenta." }
        : { disponible: true, hoy: visitas.filter((v) => v.fecha === ctx.hoy), manana: visitas.filter((v) => v.fecha === ctx.manana) },
    calendario: await consultarCalendario(ctx, rango),
  };
}
