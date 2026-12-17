"use server";

import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { sql } from "@/lib/db";
import { obtenerIp, registrarIntento, verificarLimiteIntentos } from "@/lib/rate-limit";
import {
  coordenadasValidas,
  dentroDelRadio,
  distanciaMetros,
  normalizarCodigo,
  type MotivoRechazo,
} from "@/lib/becas/asistencia";

// Ruta pública sin sesión (proxy.ts, RUTAS_PUBLICAS): como la inscripción a
// viajes, lee y escribe con `sql` directo (superuser), nunca con withUser.
// Ver db/migrations/064_becas_asistencia.sql para las reglas.

export type ResultadoAsistencia =
  | { ok: true; nombre: string; yaEstaba: boolean; actividad: string }
  | { ok: false; error: string; pedirAyuda?: boolean };

export type UbicacionEnviada = { lat: number; lng: number; precision: number | null } | null;

// Cookie propia del celular: identifica el dispositivo para que desde un
// mismo teléfono no se registren dos DNI en la misma actividad. Se puede
// esquivar con otro navegador o modo incógnito, pero corta el caso común.
const COOKIE_DISPOSITIVO = "sae_disp";

export async function registrarAsistencia(
  dniCrudo: string,
  codigoCrudo: string,
  ubicacion: UbicacionEnviada,
): Promise<ResultadoAsistencia> {
  const dni = String(dniCrudo ?? "").replace(/\D/g, "");
  const codigo = normalizarCodigo(String(codigoCrudo ?? ""));
  if (!/^\d{6,9}$/.test(dni)) return { ok: false, error: "El DNI tiene que tener entre 6 y 9 números, sin puntos." };
  if (codigo.length < 4 || codigo.length > 20) return { ok: false, error: "Revisá el código que se dijo en la actividad." };

  // Por IP el límite es alto: todo el aula sale por el WiFi de la facultad
  // con la misma IP. Por DNI es bajo: frena probar códigos al voleo.
  const ip = obtenerIp(await headers());
  const claveIp = `asistencia:ip:${ip}`;
  const claveDni = `asistencia:dni:${dni}`;
  if (
    !(await verificarLimiteIntentos(claveIp, 400, 10 * 60 * 1000)) ||
    !(await verificarLimiteIntentos(claveDni, 12, 10 * 60 * 1000))
  ) {
    return { ok: false, error: "Demasiados intentos. Esperá unos minutos o acercate a quien coordina." };
  }
  await registrarIntento(claveIp);
  await registrarIntento(claveDni);

  const [actividad] = await sql<
    [
      | {
          id: string;
          organizacion_id: string;
          nombre: string;
          radio_m: number;
          centro_lat: number | null;
          centro_lng: number | null;
        }
      | undefined,
    ]
  >`
    select id, organizacion_id, nombre, radio_m, centro_lat, centro_lng
    from beca_actividad
    where codigo = ${codigo} and codigo_vence_en > now()
  `;
  if (!actividad) {
    return { ok: false, error: "El código no es correcto o ya venció. Revisalo con quien coordina." };
  }

  const jar = await cookies();
  let dispositivo = jar.get(COOKIE_DISPOSITIVO)?.value ?? "";
  if (!/^[0-9a-f-]{36}$/.test(dispositivo)) {
    dispositivo = randomUUID();
    jar.set(COOKIE_DISPOSITIVO, dispositivo, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/asistencia",
      maxAge: 60 * 60 * 24 * 400,
    });
  }

  const lat = ubicacion?.lat;
  const lng = ubicacion?.lng;
  const precision =
    typeof ubicacion?.precision === "number" && Number.isFinite(ubicacion.precision)
      ? Math.round(ubicacion.precision)
      : null;
  const conUbicacion = coordenadasValidas(lat, lng) && actividad.centro_lat !== null && actividad.centro_lng !== null;
  const distancia = conUbicacion
    ? Math.round(distanciaMetros(actividad.centro_lat!, actividad.centro_lng!, lat!, lng!))
    : null;

  async function rechazar(motivo: MotivoRechazo) {
    await sql`
      insert into beca_asistencia_rechazo (actividad_id, dni, motivo, distancia_m, precision_m, dispositivo)
      values (${actividad!.id}, ${dni}, ${motivo}, ${distancia}, ${precision}, ${dispositivo})
    `;
  }

  const [estudiante] = await sql<[{ id: string; apellido: string; nombre: string } | undefined]>`
    select id, apellido, nombre from estudiante
    where organizacion_id = ${actividad.organizacion_id} and dni = ${dni}
  `;
  if (!estudiante) {
    await rechazar("no_padron");
    return {
      ok: false,
      error: "Ese DNI no está en el padrón de becas. Acercate a quien coordina la actividad.",
      pedirAyuda: true,
    };
  }
  const nombre = estudiante.nombre ? `${estudiante.nombre} ${estudiante.apellido}` : estudiante.apellido;

  const [previa] = await sql<[{ ok: number } | undefined]>`
    select 1 as ok from beca_asistencia
    where actividad_id = ${actividad.id} and estudiante_id = ${estudiante.id}
  `;
  if (previa) return { ok: true, nombre, yaEstaba: true, actividad: actividad.nombre };

  if (distancia === null) {
    await rechazar("sin_ubicacion");
    return {
      ok: false,
      error:
        "No pudimos leer tu ubicación. Activala para este sitio y probá de nuevo, o acercate a quien coordina para que te anote.",
      pedirAyuda: true,
    };
  }
  if (!dentroDelRadio(distancia, precision, actividad.radio_m)) {
    await rechazar("lejos");
    return {
      ok: false,
      error: `Tu ubicación da a unos ${distancia} m del lugar de la actividad. Si estás acá, probá de nuevo cerca de una ventana o acercate a quien coordina.`,
      pedirAyuda: true,
    };
  }

  try {
    await sql`
      insert into beca_asistencia (actividad_id, estudiante_id, modo, distancia_m, precision_m, dispositivo)
      values (${actividad.id}, ${estudiante.id}, 'codigo', ${distancia}, ${precision}, ${dispositivo})
    `;
  } catch (e) {
    if ((e as { code?: string }).code === "23505") {
      // Puede ser el mismo estudiante en dos pestañas (pk) o el celular ya
      // usado por otra persona (índice por dispositivo).
      const [yaEstaba] = await sql<[{ ok: number } | undefined]>`
        select 1 as ok from beca_asistencia
        where actividad_id = ${actividad.id} and estudiante_id = ${estudiante.id}
      `;
      if (yaEstaba) return { ok: true, nombre, yaEstaba: true, actividad: actividad.nombre };
      await rechazar("otro_celular");
      return {
        ok: false,
        error: "Desde este celular ya se registró otra persona en esta actividad. Cada uno tiene que hacerlo desde el suyo.",
      };
    }
    throw e;
  }

  return { ok: true, nombre, yaEstaba: false, actividad: actividad.nombre };
}
