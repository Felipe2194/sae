// Respuestas guardadas (caché de respuestas): si muchos alumnos preguntan lo
// mismo, el modelo responde la primera vez y las siguientes reciben ese mismo
// texto al instante, sin costo y sin esperar.
//
// Qué se guarda y cuándo se sirve:
// - Solo en la versión PUBLICADA (nunca en borrador) y solo la PRIMERA pregunta
//   de una conversación: con historial, la respuesta depende de lo anterior.
// - La clave es la organización (facultad) + la versión publicada + la pregunta
//   sin tildes, signos ni muletillas (claveComparacion). Publicar otra versión
//   cambia la clave, así que nunca se sirve una respuesta de una base vieja.
// - No se guarda si la pregunta tenía datos personales tapados ("[DNI oculto]"),
//   si Frevi dijo que no tenía el dato, si se cortó, si se negó o si hubo fuga.
// - Vence al terminar el día (hora de Argentina): las respuestas pueden decir
//   "hoy" o "faltan 3 días". FREVI_CACHE_DIAS=2 la hace durar hasta mañana a la noche.
// - Se descarta sola si alguien la marca Mal (equipo o alumno) o si un alumno
//   vuelve a preguntar lo mismo con otras palabras (señal "reformulada").
//
// Variables de entorno (todo apagado salvo que se prenda):
//   FREVI_CACHE_RESPUESTAS=1  prende la caché.
//   FREVI_CACHE_REVISION=1    las nuevas quedan "pendientes" hasta que alguien de
//                             la SAE las apruebe en Revisión > Guardadas. Por defecto
//                             se sirven solas (y se pueden descartar ahí mismo).
//   FREVI_CACHE_DIAS=1        días que dura (1 = hasta el fin de hoy).

import type { Db } from "./repo";
import type { ResultadoChat } from "./chat";

export interface ConfigGuardadas {
  activa: boolean;
  revision: boolean;
  dias: number;
}

export function configGuardadas(env: Record<string, string | undefined> = process.env): ConfigGuardadas {
  const dias = Math.floor(Number(env.FREVI_CACHE_DIAS));
  return {
    activa: env.FREVI_CACHE_RESPUESTAS === "1",
    revision: env.FREVI_CACHE_REVISION === "1",
    dias: Number.isFinite(dias) && dias >= 1 && dias <= 7 ? dias : 1,
  };
}

/** Largo mínimo de la clave: "a" o "?" no son una pregunta para guardar. */
const MIN_CLAVE = 3;

/** ¿Esta pregunta puede buscar o dejar una respuesta guardada? */
export function preguntaGuardable(datos: {
  config: ConfigGuardadas;
  modo: "publicada" | "borrador";
  publicacionId: string | null;
  clave: string | null;
  pregunta: string;
  mensajesPrevios: number;
}): boolean {
  if (!datos.config.activa) return false;
  if (datos.modo !== "publicada" || !datos.publicacionId) return false;
  if (!datos.clave || datos.clave.length < MIN_CLAVE) return false;
  if (datos.mensajesPrevios > 0) return false;
  // Datos personales tapados: la respuesta puede ser para esa persona en particular.
  if (/\[[^\]]* oculto\]/i.test(datos.pregunta)) return false;
  return true;
}

/** ¿La respuesta del modelo se puede guardar para servirla a otros? */
export function respuestaGuardable(r: Pick<ResultadoChat, "texto" | "stopReason" | "sinDato">): boolean {
  return r.stopReason === "end_turn" && !r.sinDato && r.texto.trim().length > 0;
}

/** Fin del día en Argentina dentro de `dias - 1` días (1 = hoy a las 23:59:59). */
export function venceEl(dias: number, ahora = new Date()): Date {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(ahora);
  const fin = new Date(`${hoy}T23:59:59.999-03:00`);
  fin.setUTCDate(fin.getUTCDate() + (dias - 1));
  return fin;
}

export interface Guardada {
  id: string;
  texto: string;
}

/** Busca una guardada activa y vigente. Si la encuentra, suma un uso. */
export async function buscarGuardada(db: Db, publicacionId: string, clave: string): Promise<Guardada | null> {
  const [g] = await db<Guardada[]>`
    update frevi_respuestas_guardadas
    set usos = usos + 1, ultimo_uso_el = now()
    where publicacion_id = ${publicacionId} and clave = ${clave}
      and estado = 'activa' and vence_el > now()
    returning id, texto`;
  return g ?? null;
}

/** Guarda la respuesta del modelo. Si ya había una para esa clave, queda la primera. */
export async function guardarParaOtros(
  db: Db,
  datos: { publicacionId: string; clave: string; mensajeId: string; pregunta: string; texto: string; config: ConfigGuardadas },
) {
  await db`
    insert into frevi_respuestas_guardadas
      (organizacion_id, publicacion_id, clave, mensaje_id, pregunta, texto, estado, vence_el)
    values (frevi_org_actual(), ${datos.publicacionId}, ${datos.clave}, ${datos.mensajeId}, ${datos.pregunta},
            ${datos.texto}, ${datos.config.revision ? "pendiente" : "activa"}, ${venceEl(datos.config.dias)})
    on conflict (organizacion_id, publicacion_id, clave) do update
      set texto = excluded.texto, mensaje_id = excluded.mensaje_id, pregunta = excluded.pregunta,
          estado = excluded.estado, vence_el = excluded.vence_el, usos = 0,
          motivo_descarte = null, revisado_por = null, creado_el = now(), ultimo_uso_el = null
      -- Solo pisa una que ya no se sirve (vencida o descartada): la vigente queda.
      where frevi_respuestas_guardadas.estado = 'descartada'
         or frevi_respuestas_guardadas.vence_el <= now()`;
}

/**
 * Descarta la guardada que tenga que ver con una respuesta: la que salió de esa
 * respuesta del modelo o la que se sirvió en ese mensaje. Se llama al marcar Mal
 * y con la señal "reformulada".
 */
export async function descartarPorMensaje(db: Db, mensajeId: string, motivo: string) {
  await db`
    update frevi_respuestas_guardadas
    set estado = 'descartada', motivo_descarte = ${motivo}
    where estado <> 'descartada'
      and (mensaje_id = ${mensajeId}
           or id = (select guardada_id from frevi_mensajes where id = ${mensajeId}))`;
}

export interface GuardadaRevision {
  id: string;
  pregunta: string;
  texto: string;
  estado: "activa" | "pendiente";
  usos: number;
  venceEl: Date;
  creadoEl: Date;
}

/** Las vigentes, para Revisión > Guardadas: pendientes primero, después las más usadas. */
export async function guardadasVigentes(db: Db): Promise<GuardadaRevision[]> {
  return db<GuardadaRevision[]>`
    select id, pregunta, texto, estado, usos, vence_el as "venceEl", creado_el as "creadoEl"
    from frevi_respuestas_guardadas
    where estado in ('activa', 'pendiente') and vence_el > now()
    order by (estado = 'pendiente') desc, usos desc, creado_el desc
    limit 100`;
}

export async function cambiarEstadoGuardada(db: Db, id: string, estado: "activa" | "descartada", por: string) {
  const [g] = await db<{ id: string }[]>`
    update frevi_respuestas_guardadas
    set estado = ${estado}, revisado_por = ${por},
        motivo_descarte = ${estado === "descartada" ? "equipo" : null}
    where id = ${id} and estado <> 'descartada'
    returning id`;
  return Boolean(g);
}

/** Borra las vencidas o descartadas de hace más de `dias` días (la llama el cron diario). */
export async function borrarGuardadasViejas(db: Db, dias = 7): Promise<number> {
  const filas = await db`
    delete from frevi_respuestas_guardadas
    where vence_el < now() - make_interval(days => ${dias})
       or (estado = 'descartada' and creado_el < now() - make_interval(days => ${dias}))`;
  return filas.count;
}
