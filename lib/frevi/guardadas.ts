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
//
// Formas distintas de la misma pregunta (migración 009): además de la clave
// exacta, cada guardada lleva una "clave de contenido" que saca las palabras de
// relleno ("me podrías decir", "las", "que") y los plurales, sin cambiar el
// orden ni tocar los "no", "sin", "cuándo", "dónde" o los números. Así "¿Cuándo
// cierran las inscripciones?" y "che, me decís cuando cierran inscripciones"
// reciben la misma respuesta guardada. Las preguntas escritas de otra manera
// ("hasta qué día me puedo anotar") NO se juntan solas, a propósito: una
// coincidencia aproximada puede dar la respuesta de otra pregunta. Esas se
// juntan cuando la SAE las aprueba como variantes de una ficha (Revisión >
// Ranking), y desde ahí salen gratis por la pregunta frecuente.
//
// La precarga de cada mañana (lib/frevi/precarga.ts) deja guardadas, antes de
// que lleguen los alumnos, las respuestas de las preguntas más hechas.

import type { Db } from "./repo";
import type { ResultadoChat } from "./chat";
import { claveComparacion } from "./normalizar";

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

/**
 * Largo máximo de la clave para guardar o buscar una respuesta. Las preguntas que
 * se repiten entre alumnos son cortas ("¿cuándo cierran las inscripciones?"); una
 * larga es un caso particular, o alguien que esconde instrucciones al final. Antes
 * la clave se cortaba a los 300 caracteres y lo que venía después no contaba: con
 * relleno ("por favor por favor…") una pregunta envenenada caía en la misma clave
 * que la pregunta común, y su respuesta se servía a todos (prueba del 18/12/2026).
 */
export const MAX_CLAVE_GUARDABLE = 160;

/** Más palabras de relleno que esto: no se busca por clave de contenido. */
const MAX_RELLENO = 8;

// Relleno que no cambia lo que se pregunta. No están "no", "sin", "cuando",
// "donde", "cuanto", "como", "quien", "cual", "puedo" ni los números: cambian
// la pregunta ("cuándo" y "dónde" se inscribe uno son dos preguntas).
const RELLENO = new Set(
  (
    "a al el la las lo los un una unos unas de del y e o u que me mi mis te tu se le les nos " +
    "es son esta estan hay quiero queria quisiera saber necesito necesitaba consultar consulta preguntar pregunta " +
    "decime decirme decis podrias podes puedes sabes sabe sabrias alguien info informacion bueno ok entonces " +
    "hola che gracias porfa favor por"
  ).split(/\s+/),
);

/** Plural a singular, lo justo para comparar: "inscripciones" y "inscripción", "fechas" y "fecha". */
function singular(w: string): string {
  if (w.length > 6 && w.endsWith("ones")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("s") && !/\d/.test(w)) return w.slice(0, -1);
  return w;
}

/**
 * Clave de contenido: la clave exacta sin relleno ni plurales, en el mismo orden.
 * Devuelve null si queda muy corta para comparar con seguridad.
 */
export function claveContenido(texto: string): string | null {
  const todas = claveComparacion(texto).split(" ").filter(Boolean);
  const palabras = todas.filter((w) => !RELLENO.has(w)).map(singular);
  // Una pregunta de verdad no trae una docena de palabras de relleno. Con más que
  // eso, sacarlas puede hacer que un texto largo y raro "parezca" una pregunta común.
  if (todas.length - palabras.length > MAX_RELLENO) return null;
  // "por favor" ya salió entero; un "por" suelto también es relleno ("por las becas").
  const clave = palabras.join(" ").slice(0, 300);
  return clave.length >= MIN_CLAVE ? clave : null;
}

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
  // Se mide la pregunta entera, no la clave ya recortada.
  if (datos.clave.length > MAX_CLAVE_GUARDABLE || claveComparacion(datos.pregunta).length > MAX_CLAVE_GUARDABLE) return false;
  if (datos.mensajesPrevios > 0) return false;
  // Datos personales tapados: la respuesta puede ser para esa persona en particular.
  if (/\[[^\]]* oculto\]/i.test(datos.pregunta)) return false;
  return true;
}

// Datos que mandan a alguien a algún lado: links, dominios, mails, números largos
// (teléfonos, CBU, cuentas) y alias de transferencia.
const RE_URL = /\bhttps?:\/\/[^\s<>()"']+/gi;
const RE_DOMINIO = /\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}\b/gi;
const RE_MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const RE_NUMERO_LARGO = /\d(?:[\d\s.\-]{4,}\d)/g;
const RE_ALIAS = /\balias\b[\s:]*["“']?([\w.\-]{4,})/gi;

const sinCola = (t: string) => t.toLowerCase().replace(/[.,;:!?)\]"'”]+$/, "");

/**
 * Links, mails, teléfonos, cuentas o alias de la respuesta que NO están en el
 * texto que Frevi tenía para responder (instrucciones + base publicada). Una
 * respuesta normal solo repite datos de la base; si trae uno que no está, lo
 * inventó o se lo hicieron escribir.
 */
export function datosAjenos(texto: string, fuente: string): string[] {
  const base = fuente.toLowerCase();
  const baseDigitos = base.replace(/\D/g, " ").replace(/\s+/g, " ");
  const ajenos = new Set<string>();
  const revisar = (dato: string) => {
    const d = sinCola(dato);
    if (d && !base.includes(d)) ajenos.add(d);
  };
  for (const m of texto.match(RE_URL) ?? []) revisar(m.replace(/\/+$/, ""));
  for (const m of texto.match(RE_MAIL) ?? []) revisar(m);
  for (const m of texto.replace(RE_URL, " ").replace(RE_MAIL, " ").match(RE_DOMINIO) ?? []) {
    // "S.A." o "p.ej." no son dominios; un dominio tiene al menos una parte de 2+ letras al final.
    if (/\.[a-z]{2,}$/i.test(m) && m.length >= 6) revisar(m);
  }
  for (const m of texto.matchAll(RE_ALIAS)) revisar(m[1]);
  for (const m of texto.match(RE_NUMERO_LARGO) ?? []) {
    const digitos = m.replace(/\D/g, "");
    if (digitos.length < 6) continue; // fechas, horas, años y montos chicos
    if (!baseDigitos.includes(digitos) && !base.replace(/\D/g, "").includes(digitos)) ajenos.add(digitos);
  }
  return [...ajenos];
}

/**
 * ¿La respuesta del modelo se puede guardar para servirla a otros? `fuente` es el
 * texto que tenía para responder: si la respuesta trae un link, mail, teléfono,
 * cuenta o alias que no está ahí, no se guarda (se le muestra solo a quien preguntó).
 */
export function respuestaGuardable(
  r: Pick<ResultadoChat, "texto" | "stopReason" | "sinDato">,
  fuente?: string,
): boolean {
  if (r.stopReason !== "end_turn" || r.sinDato || r.texto.trim().length === 0) return false;
  if (fuente !== undefined && datosAjenos(r.texto, fuente).length > 0) return false;
  return true;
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

/**
 * Busca una guardada activa y vigente: primero la misma clave y, si no hay, la
 * misma clave de contenido (otra forma de escribir la misma pregunta). Si la
 * encuentra, suma un uso.
 */
export async function buscarGuardada(
  db: Db,
  publicacionId: string,
  clave: string,
  contenido: string | null = claveContenido(clave),
): Promise<Guardada | null> {
  const [g] = await db<Guardada[]>`
    update frevi_respuestas_guardadas
    set usos = usos + 1, ultimo_uso_el = now()
    where id = (
      select id from frevi_respuestas_guardadas
      where publicacion_id = ${publicacionId}
        and (clave = ${clave} or (${contenido}::text is not null and clave_contenido = ${contenido}))
        and estado = 'activa' and vence_el > now()
      order by (clave = ${clave}) desc, usos desc, creado_el asc
      limit 1
    )
    returning id, texto`;
  return g ?? null;
}

/** Guarda la respuesta del modelo. Si ya había una para esa clave, queda la primera. */
export async function guardarParaOtros(
  db: Db,
  datos: {
    publicacionId: string;
    clave: string;
    mensajeId: string;
    pregunta: string;
    texto: string;
    config: ConfigGuardadas;
    origen?: "alumno" | "precarga";
    /**
     * Cuándo se armó el pedido (la fecha de "hoy" que vio el modelo). El vencimiento
     * se cuenta desde acá y no desde que terminó: si la respuesta cruzó la
     * medianoche, nace vencida y no se le sirve a nadie con la fecha de ayer
     * (lo encontró un modelo TLA-ts del caché de respuestas).
     */
    pedidoEl?: Date;
  },
): Promise<boolean> {
  const filas = await db`
    insert into frevi_respuestas_guardadas
      (organizacion_id, publicacion_id, clave, clave_contenido, origen, mensaje_id, pregunta, texto, estado, vence_el)
    values (frevi_org_actual(), ${datos.publicacionId}, ${datos.clave}, ${claveContenido(datos.clave)},
            ${datos.origen ?? "alumno"}, ${datos.mensajeId}, ${datos.pregunta},
            ${datos.texto}, ${datos.config.revision ? "pendiente" : "activa"}, ${venceEl(datos.config.dias, datos.pedidoEl ?? new Date())})
    on conflict (organizacion_id, publicacion_id, clave) do update
      set texto = excluded.texto, mensaje_id = excluded.mensaje_id, pregunta = excluded.pregunta,
          clave_contenido = excluded.clave_contenido, origen = excluded.origen,
          estado = excluded.estado, vence_el = excluded.vence_el, usos = 0,
          motivo_descarte = null, revisado_por = null, creado_el = now(), ultimo_uso_el = null
      -- Solo pisa una que ya no se sirve (vencida o descartada): la vigente queda.
      where frevi_respuestas_guardadas.estado = 'descartada'
         or frevi_respuestas_guardadas.vence_el <= now()`;
  return filas.count > 0;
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

/** Alumnos de redes distintas que tienen que decir que no les sirvió para tirar una guardada. */
export function minimoAlumnosParaDescartar(env: Record<string, string | undefined> = process.env): number {
  const n = Math.floor(Number(env.FREVI_CACHE_MAL_ALUMNOS));
  return Number.isFinite(n) && n >= 1 && n <= 20 ? n : 2;
}

/**
 * Lo que hace un ALUMNO (Mal en el chat público o volver a preguntar con otras
 * palabras) solo tira la guardada cuando lo dijeron alumnos de al menos `minimo`
 * redes distintas. Antes alcanzaba uno: cualquiera podía vaciar la respuesta
 * guardada de una pregunta común y dejar el lugar libre para que la próxima
 * respuesta (quizás una envenenada) quedara para todos. Lo del equipo de la SAE
 * (marca Mal, descartar en Revisión) la tira enseguida, como antes.
 * Devuelve true si la descartó.
 */
export async function descartarPorAlumnos(
  db: Db,
  mensajeId: string,
  motivo: string,
  minimo = minimoAlumnosParaDescartar(),
): Promise<boolean> {
  const [g] = await db<{ id: string; mensaje_id: string | null; redes: number }[]>`
    with g as (
      select id, mensaje_id from frevi_respuestas_guardadas
      where estado <> 'descartada'
        and (mensaje_id = ${mensajeId} or id = (select guardada_id from frevi_mensajes where id = ${mensajeId}))
      limit 1
    )
    select g.id, g.mensaje_id,
      (select count(distinct coalesce(c.red, c.huella, c.usuario_id::text))
         from frevi_mensajes m
         join frevi_conversaciones c on c.id = m.conversacion_id
        where (m.guardada_id = g.id or m.id = g.mensaje_id)
          and (exists (select 1 from frevi_feedback f
                        where f.mensaje_id = m.id and f.origen = 'alumno' and f.resultado = 'incorrecta')
               or exists (select 1 from frevi_senales s
                           where s.mensaje_id = m.id and s.tipo = 'reformulada')))::int as redes
    from g`;
  if (!g || g.redes < minimo) return false;
  await descartarPorMensaje(db, mensajeId, motivo);
  return true;
}

export interface GuardadaRevision {
  id: string;
  pregunta: string;
  texto: string;
  estado: "activa" | "pendiente";
  origen: "alumno" | "precarga";
  usos: number;
  venceEl: Date;
  creadoEl: Date;
}

/** Las vigentes, para Revisión > Guardadas: pendientes primero, después las más usadas. */
export async function guardadasVigentes(db: Db): Promise<GuardadaRevision[]> {
  return db<GuardadaRevision[]>`
    select id, pregunta, texto, estado, origen, usos, vence_el as "venceEl", creado_el as "creadoEl"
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
