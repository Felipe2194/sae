"use server";

import { revalidatePath } from "next/cache";
import { sql, withUser } from "@/lib/db";
import { requirePermiso } from "@/lib/sesion";
import { DURACIONES_MIN, coordenadasValidas, generarCodigo } from "@/lib/becas/asistencia";

// Acciones de quien coordina las actividades de becas (migración 064). Las
// validaciones esperables vuelven como `{ error }`: en producción Next oculta
// el mensaje de un throw.
type Resultado<T = object> = ({ ok: true } & T) | { error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const codigoPg = (e: unknown) => (e as { code?: string } | null)?.code;

function texto(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim().slice(0, max);
  return t === "" ? null : t;
}

export type ActividadInput = {
  nombre: string;
  fecha: string;
  lugar: string;
  notas: string;
  radio_m: number;
};

function revalidar(id?: string) {
  revalidatePath("/becas");
  if (id) revalidatePath(`/becas/actividades/${id}`);
}

export async function guardarActividad(
  id: string | null,
  data: ActividadInput,
): Promise<Resultado<{ id: string }>> {
  const session = await requirePermiso("becas", "editor");
  const nombre = texto(data.nombre, 120);
  if (!nombre) return { error: "La actividad necesita un nombre." };
  if (typeof data.fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.fecha)) {
    return { error: "Elegí la fecha de la actividad." };
  }
  const lugar = texto(data.lugar, 120);
  const notas = typeof data.notas === "string" ? data.notas.trim().slice(0, 2000) || null : null;
  const radio = Number.isInteger(data.radio_m) ? Math.min(2000, Math.max(50, data.radio_m)) : 200;
  if (id !== null && !esUuid(id)) return { error: "La actividad no existe." };

  const nuevoId = await withUser(session.user.id, async (tx) => {
    if (id) {
      await tx`
        update beca_actividad
        set nombre = ${nombre}, fecha = ${data.fecha}, lugar = ${lugar}, notas = ${notas}, radio_m = ${radio}
        where id = ${id} and organizacion_id = mi_organizacion_id()
      `;
      return id;
    }
    const [fila] = await tx<[{ id: string }]>`
      insert into beca_actividad (organizacion_id, nombre, fecha, lugar, notas, radio_m, creado_por)
      values (mi_organizacion_id(), ${nombre}, ${data.fecha}, ${lugar}, ${notas}, ${radio}, ${session.user.id})
      returning id
    `;
    return fila.id;
  });
  revalidar(nuevoId);
  return { ok: true, id: nuevoId };
}

export async function eliminarActividad(id: string): Promise<Resultado> {
  const session = await requirePermiso("becas", "editor");
  if (!esUuid(id)) return { error: "La actividad no existe." };
  await withUser(session.user.id, async (tx) => {
    await tx`delete from beca_actividad where id = ${id} and organizacion_id = mi_organizacion_id()`;
  });
  revalidar();
  return { ok: true };
}

// Abre (o renueva) la ventana para dar el presente: código nuevo que vence en
// `minutos` y la ubicación de quien coordina como centro.
export async function abrirAsistencia(
  id: string,
  ubicacion: { lat: number; lng: number; precision: number | null },
  minutos: number,
): Promise<Resultado<{ codigo: string }>> {
  const session = await requirePermiso("becas", "editor");
  if (!esUuid(id)) return { error: "La actividad no existe." };
  if (!coordenadasValidas(ubicacion?.lat, ubicacion?.lng)) {
    return { error: "No se pudo leer tu ubicación. Activala y probá de nuevo." };
  }
  const duracion = (DURACIONES_MIN as readonly number[]).includes(minutos) ? minutos : 5;
  const precision =
    typeof ubicacion.precision === "number" && Number.isFinite(ubicacion.precision)
      ? Math.round(ubicacion.precision)
      : null;

  // Libera los códigos vencidos de todas las organizaciones (el índice único
  // es global, porque la página pública busca solo por código). Con `sql`
  // directo: con RLS solo se verían los propios.
  await sql`update beca_actividad set codigo = null where codigo is not null and codigo_vence_en < now()`;

  for (let intento = 0; intento < 6; intento++) {
    const codigo = generarCodigo();
    try {
      const actualizadas = await withUser(session.user.id, async (tx) => {
        const r = await tx`
          update beca_actividad
          set codigo = ${codigo},
              codigo_vence_en = now() + make_interval(mins => ${duracion}),
              centro_lat = ${ubicacion.lat}, centro_lng = ${ubicacion.lng},
              centro_precision_m = ${precision}
          where id = ${id} and organizacion_id = mi_organizacion_id()
        `;
        return r.count;
      });
      if (actualizadas === 0) return { error: "La actividad no existe." };
      revalidar(id);
      return { ok: true, codigo };
    } catch (e) {
      if (codigoPg(e) !== "23505") throw e;
      // Código repetido con otra actividad abierta: se prueba otro.
    }
  }
  return { error: "No se pudo generar un código. Probá de nuevo." };
}

export async function cerrarAsistencia(id: string): Promise<Resultado> {
  const session = await requirePermiso("becas", "editor");
  if (!esUuid(id)) return { error: "La actividad no existe." };
  await withUser(session.user.id, async (tx) => {
    await tx`
      update beca_actividad set codigo = null, codigo_vence_en = null
      where id = ${id} and organizacion_id = mi_organizacion_id()
    `;
  });
  revalidar(id);
  return { ok: true };
}

// Para quien no pudo registrarse solo (sin ubicación, GPS que da lejos,
// celular sin batería): lo marca el equipo y queda quién fue.
export async function marcarPresenteManual(actividadId: string, estudianteId: string): Promise<Resultado> {
  const session = await requirePermiso("becas", "editor");
  if (!esUuid(actividadId) || !esUuid(estudianteId)) return { error: "Datos inválidos." };
  await withUser(session.user.id, async (tx) => {
    await tx`
      insert into beca_asistencia (actividad_id, estudiante_id, modo, marcada_por)
      values (${actividadId}, ${estudianteId}, 'manual', ${session.user.id})
      on conflict (actividad_id, estudiante_id) do nothing
    `;
  });
  revalidar(actividadId);
  return { ok: true };
}

export async function quitarAsistencia(actividadId: string, estudianteId: string): Promise<Resultado> {
  const session = await requirePermiso("becas", "editor");
  if (!esUuid(actividadId) || !esUuid(estudianteId)) return { error: "Datos inválidos." };
  await withUser(session.user.id, async (tx) => {
    await tx`
      delete from beca_asistencia
      where actividad_id = ${actividadId} and estudiante_id = ${estudianteId}
    `;
  });
  revalidar(actividadId);
  return { ok: true };
}
