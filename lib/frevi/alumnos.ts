// Bien / Mal de los alumnos en el chat público (etapa 4 del plan de crecimiento).
//
// Un alumno puede marcar cada respuesta una vez (y cambiar su marca). No se
// guarda quién: la marca queda con origen 'alumno', sin usuario, y solo se
// acepta si la respuesta es de una conversación pública con su misma huella.
// Las marcas Mal no entran una por una a la bandeja del equipo: suman una
// señal 'alumno' al grupo de la pregunta, que aparece en Señales con 2 Mal o
// con un dato viejo (lib/frevi/senales-db.ts).

import type { Db } from "./repo";
import type { TipoProblema } from "./marcas";
import { descartarPorAlumnos } from "./guardadas";

/** Motivos cortos que ve el alumno, y el motivo del equipo con que se guardan. */
export const MOTIVOS_ALUMNO = {
  dato_viejo: { texto: "El dato está viejo", tipo: "dato_viejo" },
  no_entendio: { texto: "No entendió lo que pregunté", tipo: "no_pertinente" },
  incompleta: { texto: "Le falta información", tipo: "falta_dato" },
  otro: { texto: "Otro", tipo: "otro" },
} as const satisfies Record<string, { texto: string; tipo: TipoProblema }>;

export type MotivoAlumno = keyof typeof MOTIVOS_ALUMNO;

export interface MarcaAlumno {
  mensajeId: string;
  bien: boolean;
  motivo: MotivoAlumno | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lo que manda el navegador. Sin texto libre: solo la respuesta, Bien o Mal, y un motivo de la lista. */
export function validarMarcaAlumno(entrada: unknown): MarcaAlumno | null {
  if (!entrada || typeof entrada !== "object") return null;
  const e = entrada as Record<string, unknown>;
  if (typeof e.mensajeId !== "string" || !UUID.test(e.mensajeId) || typeof e.bien !== "boolean") return null;
  if (e.bien) return { mensajeId: e.mensajeId, bien: true, motivo: null };
  const motivo = typeof e.motivo === "string" && e.motivo in MOTIVOS_ALUMNO ? (e.motivo as MotivoAlumno) : "otro";
  return { mensajeId: e.mensajeId, bien: false, motivo };
}

/**
 * Guarda (o cambia) la marca. Devuelve false si la respuesta no existe, no es
 * del chat público o no es de este dispositivo. Las respuestas fijas (saludos,
 * límites) no se marcan.
 */
export async function guardarMarcaAlumno(db: Db, huella: string, m: MarcaAlumno): Promise<boolean> {
  const [msj] = await db<{ id: string; clave: string | null }[]>`
    select m.id,
           (select e.clave from frevi_mensajes e
             where e.conversacion_id = m.conversacion_id and e.rol = 'estudiante' and e.creado_el <= m.creado_el
             order by e.creado_el desc limit 1) as clave
    from frevi_mensajes m
    join frevi_conversaciones c on c.id = m.conversacion_id
    where m.id = ${m.mensajeId} and m.rol = 'frevi' and m.origen in ('modelo', 'faq', 'guardada')
      and c.canal = 'publico' and c.huella = ${huella}`;
  if (!msj) return false;

  const tipo = m.motivo ? MOTIVOS_ALUMNO[m.motivo].tipo : null;
  await db`
    insert into frevi_feedback (organizacion_id, mensaje_id, usuario_id, origen, resultado, tipo_problema, estado)
    values (frevi_org_actual(), ${m.mensajeId}, null, 'alumno', ${m.bien ? "correcta" : "incorrecta"}, ${tipo},
            ${m.bien ? "resuelta" : "pendiente"})
    on conflict (mensaje_id) where origen = 'alumno' do update set
      resultado = excluded.resultado, tipo_problema = excluded.tipo_problema,
      estado = excluded.estado, actualizado_el = now()`;

  // Una respuesta guardada que alumnos de varias redes marcan Mal deja de servirse (lib/frevi/guardadas.ts).
  if (!m.bien) await descartarPorAlumnos(db, m.mensajeId, "mal_alumno");

  if (m.bien) {
    await db`delete from frevi_senales where mensaje_id = ${m.mensajeId} and tipo = 'alumno' and estado = 'abierta'`;
  } else if (msj.clave) {
    await db`
      insert into frevi_senales (organizacion_id, mensaje_id, tipo, clave, detalle)
      values (frevi_org_actual(), ${m.mensajeId}, 'alumno', ${msj.clave}, ${m.motivo})
      on conflict (mensaje_id, tipo) do update set detalle = excluded.detalle
        where frevi_senales.estado = 'abierta'`;
  }
  return true;
}

/** Borra lo público de más de `dias` días (conversaciones con sus mensajes, marcas y señales). */
export async function borrarPublicoViejo(db: Db, dias = 90): Promise<number> {
  const [r] = await db<{ n: number }[]>`select frevi_borrar_publico(${dias}) as n`;
  return r.n;
}
