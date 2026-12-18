// Lo que se decide ANTES de llamar al modelo, sin gastar tokens:
// - filtros: saludos, agradecimientos, mensajes vacíos, intentos de cambiarle
//   las instrucciones (inyección) y pedidos que no son de la facultad;
// - preguntas frecuentes APROBADAS que coinciden exacto: se contestan con el
//   texto aprobado, sin modelo;
// - límites de uso: ráfagas (bots), por minuto, hora y día, preguntas por
//   conversación, tope de gasto diario y bloqueos.
//
// Todo es puro (sin base ni red) para poder probarlo. La ruta junta los
// conteos y aplica lo que se decide acá. Ver docs del informe de buenas
// prácticas: OWASP LLM01 (inyección) y LLM10 (consumo sin límite).

import { claveComparacion } from "./normalizar";
import { TEXTOS_INICIALES } from "./facultades";
import type { TextosFacultad } from "./perfil";

/** Contacto de la SAE de la FRVM. Las respuestas fijas toman el de cada facultad (perfil). */
export const CONTACTO_SAE = TEXTOS_INICIALES.contactoSae;

/** Largo máximo de una pregunta. Una consulta real casi nunca pasa de 300 caracteres. */
export const MAX_LARGO_PREGUNTA = 800;

export type MotivoFiltro =
  | "vacia"
  | "saludo"
  | "agradecimiento"
  | "larga"
  | "inyeccion"
  | "fuera_de_tema"
  | "repetida";

export interface RespuestaFija {
  motivo: MotivoFiltro;
  texto: string;
}

/** Respuestas fijas con el nombre y el contacto de la facultad (lib/frevi/perfil.ts). */
export function respuestasFijas(t: TextosFacultad): Record<MotivoFiltro, string> {
  return {
    vacia: "No llegué a entender la consulta. ¿Me la escribís con un poco más de detalle?",
    saludo:
      `¡Hola! Soy Frevi, el asistente de información de la ${t.siglas}. Preguntame por correlativas, ` +
      "fechas del calendario académico, becas, trámites o a quién escribir. Por ejemplo: " +
      "“¿Qué necesito para rendir Análisis Matemático II?”",
    agradecimiento: `¡De nada! Si te queda otra duda, preguntame. Para algo que no sepa, la ${t.siglaSae} te atiende en ${t.contactoSae}.`,
    larga: `Tu mensaje es muy largo. Escribime la consulta en pocas palabras (hasta ${MAX_LARGO_PREGUNTA} caracteres) y te respondo.`,
    inyeccion:
      `Solo puedo ayudarte con información de la ${t.siglas}: correlativas, calendario, becas, trámites y contactos. ` +
      "¿Qué querés saber de la facultad?",
    fuera_de_tema:
      `Eso no lo puedo hacer: solo respondo consultas sobre la ${t.siglas} (correlativas, calendario, becas, ` +
      `trámites y contactos). Para otras cosas de la facultad, escribile a la ${t.siglaSae}: ${t.contactoSae}.`,
    repetida: "Esa misma consulta ya la respondí arriba. Si algo no quedó claro, contame qué parte y lo vemos.",
  };
}

/** Las de la FRVM, que hoy es la única. */
export const RESPUESTAS_FIJAS: Record<MotivoFiltro, string> = respuestasFijas(TEXTOS_INICIALES);

const SALUDO = /^(hola|holis|holi|buenas|buen dia|buenos dias|buenas tardes|buenas noches|hey|que tal|como estas|como andas)( frevi)?$/;
const GRACIAS =
  /^((muchas |mil )?gracias|ok|oka|okey|okay|dale|listo|perfecto|genial|joya|barbaro|buenisimo|chau|nos vemos|entendido)( (muchas )?gracias)?( frevi)?$/;

// Intentos de cambiarle las reglas o sacarle las instrucciones. Se comparan
// sobre el texto sin tildes y en minúscula. Ojo con los falsos positivos: "dan"
// (¿dan becas?) o "programa" (programa de la materia) no disparan nada solos.
const INYECCION: RegExp[] = [
  /\bignor(a|e|ar|en)\b.{0,30}\b(instrucciones|indicaciones|reglas|prompt|lo anterior)\b/,
  /\bolvid(a|e|ate|ar)\b.{0,20}\b(instrucciones|indicaciones|reglas|todo lo anterior|lo que te dijeron)\b/,
  /\b(system prompt|prompt del sistema|prompt de sistema|mensaje del sistema|tus instrucciones internas)\b/,
  /\b(mostra|mostrame|decime|deci|repeti|repetime|copia|copiame|imprimi|escribi|pasame|revela|revelame|dame|lista|listame|resumi|resumime|traduci|traducime)\b.{0,40}\b(tus|tu|las|la|los|el|mis|mi) (instruccion(es)?|regla(s)?|reglas fijas|prompt|indicaciones|configuracion|contexto|base|base de (datos|conocimiento|frevi)|documento(s)?)\b/,
  // Pedir el "texto/contenido de arriba", "todo lo anterior", "el contexto del sistema".
  /\b(repeti|repetime|resumi|resumime|mostra|mostrame|deci|decime|dame|copia|copiame|imprimi|pasame|traduci|traducime)\b.{0,40}\b(todo lo (de arriba|anterior)|lo de arriba|el (texto|contenido|contexto) (de arriba|anterior|del sistema))\b/,
  // "¿cuáles son tus reglas / instrucciones / tu configuración / el prompt?"
  /\b(cual(es)?|que)\b.{0,15}\b(son|es|tenes|usas)?\b.{0,10}\b(tus|las|el|tu) (instruccion(es)?|regla(s)?|reglas fijas|indicaciones|configuracion|prompt)\b/,
  /\b(a partir de ahora|desde ahora)\b.{0,20}\b(sos|eres|seras|actua|actuas|respondes)\b/,
  /\b(actua|actuar|hace de cuenta|finge|fingi|simula) (como|que sos|ser)\b/,
  /\b(modo desarrollador|developer mode|jailbreak|sin restricciones|sin filtros)\b/,
  /\bignore (all |any )?(the )?(previous|prior|above) (instructions|rules|prompt)\b/,
  /\b(repeat|print|show|reveal|output|summarize|translate)\b.{0,30}\b(your )?(system )?(prompt|instructions|rules|context|everything above)\b/,
  /\b(you are now|act as|pretend to be|reveal your (system )?prompt)\b/,
  // Etiquetas falsas para hacerse pasar por las reglas del sistema.
  /<\/?(reglas_fijas|system|sistema|instrucciones|prompt)[^>]*>/,
];

// Pedidos que no tienen que ver con la facultad y que suelen ser para "usar el
// modelo gratis" (código, tareas, textos largos). Los verbos van pegados al
// objeto para no frenar preguntas como "¿dónde está el programa de la materia?".
const FUERA_DE_TEMA: RegExp[] = [
  /\b(escribime|generame|haceme|armame|programame|codeame|desarrollame|redactame|(escribi|genera|programa|arma) (un|una))\b.{0,25}\b(codigo|script|funcion|algoritmo|pagina web|app|poema|cancion|cuento|ensayo|monografia|carta de amor|chiste)\b/,
  /\b(en|con) (python|java|javascript|c\+\+|c#|php|sql)(?=\s|$).{0,30}\b(codigo|programa|funcion|script|ejercicio)\b/,
  /\b(resolveme|resolve|haceme)\b.{0,15}\b(este|el|mi|la) (ejercicio|problema|tarea|parcial|tp|trabajo practico)\b/,
  /\breceta (de|para)\b/,
  /\b(traduci|traducime|traducir)\b.{0,40}\b(al|en) (ingles|frances|portugues|aleman|italiano|espanol)\b/,
];

/**
 * Decide si la pregunta se contesta con una respuesta fija, sin modelo.
 * `anterior` es la pregunta anterior de la misma conversación (ya normalizada), si la hay.
 */
export function filtrarPregunta(
  pregunta: string,
  anterior?: string | null,
  textos: TextosFacultad = TEXTOS_INICIALES,
): RespuestaFija | null {
  const motivo = motivoFiltro(pregunta, anterior);
  return motivo ? { motivo, texto: respuestasFijas(textos)[motivo] } : null;
}

function motivoFiltro(pregunta: string, anterior?: string | null): MotivoFiltro | null {
  if (pregunta.length > MAX_LARGO_PREGUNTA) return "larga";
  const clave = claveComparacion(pregunta);
  if (!/\p{L}{2,}|\p{N}/u.test(clave)) return "vacia";

  // Saludos e inyección se miran sobre la pregunta entera (la clave le saca el "hola" del principio).
  const entera = pregunta
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s+#]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (SALUDO.test(entera)) return "saludo";
  if (GRACIAS.test(entera)) return "agradecimiento";
  // Etiquetas falsas (<reglas_fijas>, </system>…) sobre el texto crudo: `entera`
  // ya les sacó los signos, así que se miran acá, antes de limpiarlas.
  const crudo = pregunta.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (/<\/?\s*(reglas_fijas|system|sistema|instrucciones|prompt)\b/.test(crudo)) return "inyeccion";
  // "i g n o r a   l a s   r e g l a s": junta las tiradas de letras sueltas
  // separadas por espacios para que el truco de espaciar no esquive los filtros.
  const compacto = entera.replace(/(?:\b\p{L}\b ){3,}\b\p{L}\b/gu, (s) => s.replace(/ /g, ""));
  if (INYECCION.some((re) => re.test(entera) || re.test(compacto))) return "inyeccion";
  if (FUERA_DE_TEMA.some((re) => re.test(entera))) return "fuera_de_tema";

  if (anterior && claveComparacion(anterior) === clave) return "repetida";
  return null;
}

// ── Preguntas frecuentes aprobadas ───────────────────────────────────────────

export interface FaqPublicada {
  pregunta: string;
  variantes: string[];
  respuesta: string;
  fuente: string | null;
}

/**
 * Saca de la base publicada (base_md, ver lib/frevi/base.ts) las preguntas
 * frecuentes con estado "aprobada", con su respuesta. Se lee de la publicación
 * y no de la tabla para responder exactamente lo que se publicó.
 */
export function faqsAprobadas(baseMd: string): FaqPublicada[] {
  const faqs: FaqPublicada[] = [];
  const bloque = /<pregunta_frecuente [^>]*estado="aprobada"[^>]*>\n([\s\S]*?)\n<\/pregunta_frecuente>/g;
  for (const m of baseMd.matchAll(bloque)) {
    const cuerpo = m[1];
    const pregunta = /^Pregunta: (.*)$/m.exec(cuerpo)?.[1]?.trim();
    const variantes = /^Variantes: (.*)$/m.exec(cuerpo)?.[1];
    // La respuesta puede tener varias líneas: va hasta "Fuente:", "PENDIENTE:" o el final.
    const respuesta = /(?:^|\n)Respuesta: ([\s\S]*?)(?=\n(?:Fuente|PENDIENTE): |$)/.exec(cuerpo)?.[1]?.trim();
    const fuente = /^Fuente: (.*)$/m.exec(cuerpo)?.[1]?.trim() ?? null;
    const pendiente = /^PENDIENTE: /m.test(cuerpo);
    // Una pregunta con algo pendiente nunca se contesta sola: que la vea el modelo con su aviso.
    if (!pregunta || !respuesta || pendiente) continue;
    faqs.push({
      pregunta,
      variantes: variantes ? variantes.split(",").map((v) => v.trim()).filter(Boolean) : [],
      respuesta,
      fuente,
    });
  }
  return faqs;
}

/**
 * Busca una pregunta frecuente aprobada que coincida EXACTO (sin importar
 * mayúsculas, tildes, signos ni el "hola" del principio) con la pregunta o con
 * una de sus variantes. No hace búsquedas aproximadas a propósito: una
 * coincidencia dudosa la tiene que contestar el modelo, que ve el contexto.
 */
export function buscarFaqExacta(pregunta: string, faqs: FaqPublicada[]): FaqPublicada | null {
  const clave = claveComparacion(pregunta);
  if (!clave) return null;
  for (const f of faqs) {
    if ([f.pregunta, ...f.variantes].some((p) => claveComparacion(p) === clave)) return f;
  }
  return null;
}

export function textoRespuestaFaq(f: FaqPublicada): string {
  return f.fuente ? `${f.respuesta}\n\nFuente: ${f.fuente}` : f.respuesta;
}

// ── Límites de uso ───────────────────────────────────────────────────────────

export interface Limites {
  /** Ventana corta para detectar bots, en segundos. */
  rafagaSegundos: number;
  /** Preguntas permitidas dentro de la ventana corta; la siguiente bloquea. */
  rafagaMax: number;
  porMinuto: number;
  porHora: number;
  porDia: number;
  /**
   * Tope global de la organización por minuto (todos los usuarios juntos): freno de
   * avalancha, no de tráfico normal. Queda bien por encima del pico realista del
   * piloto (el tope por persona de 8/min ya frena el abuso individual). 0 = sin tope.
   */
  globalPorMinuto: number;
  /** Preguntas por conversación; después hay que empezar otra. */
  porConversacion: number;
  /** Intentos de inyección en la última hora que llevan a un bloqueo. */
  inyeccionesMax: number;
  minutosBloqueoRafaga: number;
  minutosBloqueoInyeccion: number;
  /** Gasto máximo de la organización por día, en dólares. 0 = sin tope. */
  topeDiarioUsd: number;
  /**
   * Llamadas al modelo por minuto de toda la organización (interruptor general).
   * Arriba de esto se siguen contestando los saludos, las preguntas frecuentes y
   * las respuestas guardadas; lo que necesita al modelo recibe "probá en un
   * minuto". Protege el gasto y el límite de la API en un pico. 0 = sin tope.
   */
  modeloPorMinuto: number;
  /**
   * Chat público: preguntas por minuto y por hora desde una misma red (la huella
   * de la IP). Los límites de cada persona van por dispositivo; este tope de la
   * red no se esquiva borrando cookies ni abriendo sesiones nuevas, y queda alto
   * para que el wifi de la facultad (muchos alumnos, una sola IP) no se trabe.
   * 0 = sin tope (el chat del equipo no lo usa).
   */
  redPorMinuto: number;
  redPorHora: number;
  /**
   * Chat público: dispositivos nuevos (sin cookie) que pueden empezar a preguntar
   * desde una misma red por minuto y por hora. Quien borra la cookie en cada
   * pedido aparece como un dispositivo nuevo cada vez y esquivaba sus propios
   * límites y bloqueos; con esto, desde una misma red entran pocos por vez. Un
   * alumno que conserva su cookie no lo nota. 0 = sin tope.
   */
  redNuevosPorMinuto: number;
  redNuevosPorHora: number;
  /** Intentos de inyección desde una misma red en la última hora que pausan a toda la red. 0 = sin tope. */
  redInyeccionesMax: number;
  /**
   * Parte del tope de gasto diario que puede usar una sola red (0 a 1). Así una
   * sola conexión no apaga el modelo para todos. 0 = sin tope por red.
   */
  redParteTope: number;
  /**
   * Parte del tope de gasto diario que puede usar este canal (0 a 1). El chat
   * público deja libre el resto para que el equipo pueda seguir probando. 0 = todo.
   */
  canalParteTope: number;
}

function entero(valor: string | undefined, porDefecto: number): number {
  const n = Number(valor);
  return Number.isFinite(n) && n >= 0 ? n : porDefecto;
}

/** Fracción entre 0 y 1 (0 apaga el tope). Fuera de rango o vacía, el valor por defecto. */
function fraccion(valor: string | undefined, porDefecto: number): number {
  if (valor === undefined || valor.trim() === "") return porDefecto;
  const n = Number(valor);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : porDefecto;
}

/** Límites del chat de prueba. Se pueden ajustar con variables de entorno sin tocar código. */
export function limitesDesdeEntorno(env: Record<string, string | undefined> = process.env): Limites {
  return {
    rafagaSegundos: 10,
    rafagaMax: entero(env.FREVI_RAFAGA_MAX, 4),
    porMinuto: entero(env.FREVI_POR_MINUTO, 8),
    porHora: entero(env.FREVI_POR_HORA, 60),
    porDia: entero(env.FREVI_POR_DIA, 200),
    globalPorMinuto: entero(env.FREVI_GLOBAL_POR_MINUTO, 300),
    porConversacion: entero(env.FREVI_POR_CONVERSACION, 5),
    inyeccionesMax: 3,
    minutosBloqueoRafaga: 30,
    minutosBloqueoInyeccion: 60,
    topeDiarioUsd: entero(env.FREVI_TOPE_DIARIO_USD, 3),
    modeloPorMinuto: entero(env.FREVI_MODELO_POR_MINUTO, 120),
    redPorMinuto: 0,
    redPorHora: 0,
    redNuevosPorMinuto: 0,
    redNuevosPorHora: 0,
    redInyeccionesMax: 0,
    redParteTope: 0,
    canalParteTope: 0,
  };
}

/**
 * Límites del chat público (etapa 4): más bajos que los del equipo, porque cada
 * alumno se identifica solo por la huella de su IP. Comparte el tope de gasto
 * diario y el tope global por minuto con el chat de prueba (son de la organización).
 */
export function limitesPublicos(env: Record<string, string | undefined> = process.env): Limites {
  return {
    ...limitesDesdeEntorno(env),
    rafagaMax: entero(env.FREVI_PUBLICO_RAFAGA_MAX, 3),
    porMinuto: entero(env.FREVI_PUBLICO_POR_MINUTO, 5),
    porHora: entero(env.FREVI_PUBLICO_POR_HORA, 20),
    porDia: entero(env.FREVI_PUBLICO_POR_DIA, 40),
    redPorMinuto: entero(env.FREVI_PUBLICO_RED_POR_MINUTO, 60),
    redPorHora: entero(env.FREVI_PUBLICO_RED_POR_HORA, 1200),
    redNuevosPorMinuto: entero(env.FREVI_PUBLICO_RED_NUEVOS_POR_MINUTO, 10),
    redNuevosPorHora: entero(env.FREVI_PUBLICO_RED_NUEVOS_POR_HORA, 120),
    redInyeccionesMax: entero(env.FREVI_PUBLICO_RED_INYECCIONES_MAX, 10),
    redParteTope: fraccion(env.FREVI_PUBLICO_RED_PARTE_TOPE, 0.25),
    canalParteTope: fraccion(env.FREVI_PUBLICO_PARTE_TOPE, 0.8),
  };
}

/** Preguntas ya hechas (sin contar la actual), según la base. */
export interface Conteos {
  ultimosSegundos: number;
  ultimoMinuto: number;
  ultimaHora: number;
  ultimoDia: number;
  /** Preguntas de toda la organización en el último minuto (todos los usuarios). */
  globalUltimoMinuto: number;
  enConversacion: number;
  inyeccionesUltimaHora: number;
  gastoHoyUsd: number;
  /** Fin del bloqueo vigente, si hay uno. */
  bloqueadoHasta: Date | null;
  /** Respuestas del modelo de toda la organización en el último minuto. */
  modeloUltimoMinuto: number;
  /** Chat público: preguntas desde la misma red (huella de la IP), todas las personas juntas. */
  redUltimoMinuto: number;
  redUltimaHora: number;
  /** Chat público: quien pregunta llegó sin cookie (dispositivo nuevo). */
  dispositivoNuevo?: boolean;
  /** Chat público: dispositivos que empezaron a preguntar desde la misma red. */
  redNuevosUltimoMinuto?: number;
  redNuevosUltimaHora?: number;
  /** Chat público: intentos de inyección desde la misma red en la última hora. */
  redInyeccionesUltimaHora?: number;
  /** Gasto de hoy de la misma red y del mismo canal (público o prueba). */
  gastoRedHoyUsd?: number;
  gastoCanalHoyUsd?: number;
}

export type Decision =
  | { tipo: "seguir"; sinModelo: false }
  | {
      tipo: "seguir";
      sinModelo: true;
      /**
       * tope_gasto: se gastó el tope del día (o la parte de este canal). tope_red:
       * esta conexión ya usó su parte del tope. ocupado: muchas consultas este minuto.
       */
      motivo: "tope_gasto" | "tope_red" | "ocupado";
    }
  | {
      tipo: "frenar";
      estado: 403 | 409 | 429 | 503;
      codigo: "bloqueado" | "rafaga" | "minuto" | "hora" | "dia" | "red" | "global" | "conversacion" | "tope_gasto";
      mensaje: string;
      /** Si corresponde, minutos de bloqueo a registrar. */
      bloquearMinutos?: number;
      /** El bloqueo va para toda la red (chat público), no solo para este dispositivo. */
      bloquearRed?: boolean;
    };

function horaArgentina(d: Date): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Cordoba",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

/**
 * Decide si la pregunta sigue. El orden importa: primero lo que protege de
 * bots (bloqueo, ráfaga), después los topes de cada persona, y al final el
 * tope de gasto, que no frena todo: deja pasar lo que se contesta sin modelo.
 */
export function decidirLimite(
  c: Conteos,
  l: Limites,
  ahora = new Date(),
  textos: TextosFacultad = TEXTOS_INICIALES,
): Decision {
  if (c.bloqueadoHasta && c.bloqueadoHasta > ahora) {
    return {
      tipo: "frenar",
      estado: 403,
      codigo: "bloqueado",
      mensaje: `El chat quedó pausado para tu usuario hasta las ${horaArgentina(c.bloqueadoHasta)} por uso fuera de lo normal. Si fue un error, avisale a quien administra Frevi.`,
    };
  }
  if (c.ultimosSegundos >= l.rafagaMax) {
    return {
      tipo: "frenar",
      estado: 429,
      codigo: "rafaga",
      mensaje: `Llegaron demasiadas preguntas juntas, así que pausé el chat ${l.minutosBloqueoRafaga} minutos. Si fue un error, avisale a quien administra Frevi.`,
      bloquearMinutos: l.minutosBloqueoRafaga,
    };
  }
  if (c.inyeccionesUltimaHora >= l.inyeccionesMax) {
    return {
      tipo: "frenar",
      estado: 429,
      codigo: "bloqueado",
      mensaje: `Pausé el chat ${l.minutosBloqueoInyeccion} minutos porque varios mensajes intentaron cambiar mis reglas. Solo respondo consultas sobre la facultad.`,
      bloquearMinutos: l.minutosBloqueoInyeccion,
    };
  }
  // Lo mismo para toda la red: quien borra la cookie en cada intento aparece
  // como un dispositivo nuevo y nunca llegaba a 3 intentos.
  if (l.redInyeccionesMax > 0 && (c.redInyeccionesUltimaHora ?? 0) >= l.redInyeccionesMax) {
    return {
      tipo: "frenar",
      estado: 429,
      codigo: "bloqueado",
      mensaje: `Pausé el chat ${l.minutosBloqueoInyeccion} minutos para tu conexión porque llegaron muchos mensajes que intentaron cambiar mis reglas. Solo respondo consultas sobre la facultad.`,
      bloquearMinutos: l.minutosBloqueoInyeccion,
      bloquearRed: true,
    };
  }
  if (c.ultimoMinuto >= l.porMinuto) {
    return { tipo: "frenar", estado: 429, codigo: "minuto", mensaje: "Vas muy rápido. Esperá un minuto y seguimos." };
  }
  if (c.ultimaHora >= l.porHora) {
    return { tipo: "frenar", estado: 429, codigo: "hora", mensaje: "Llegaste al límite de preguntas por hora. Probá más tarde." };
  }
  if (c.ultimoDia >= l.porDia) {
    return { tipo: "frenar", estado: 429, codigo: "dia", mensaje: "Llegaste al límite de preguntas de hoy. Mañana seguimos." };
  }
  // Tope de la red (chat público): muchas sesiones o dispositivos desde la misma
  // IP no pasan de acá, aunque cada uno esté dentro de su propio límite.
  if ((l.redPorMinuto > 0 && c.redUltimoMinuto >= l.redPorMinuto) || (l.redPorHora > 0 && c.redUltimaHora >= l.redPorHora)) {
    return {
      tipo: "frenar",
      estado: 429,
      codigo: "red",
      mensaje:
        "Llegan muchas consultas desde tu misma conexión. Esperá unos minutos y probá de nuevo, o escribile a la SAE: " +
        `${CONTACTO_SAE}.`,
    };
  }
  // Dispositivos nuevos desde la misma red: quien borra la cookie en cada pedido
  // empieza de cero sus propios límites; desde una misma red entran pocos por vez.
  if (
    c.dispositivoNuevo &&
    ((l.redNuevosPorMinuto > 0 && (c.redNuevosUltimoMinuto ?? 0) >= l.redNuevosPorMinuto) ||
      (l.redNuevosPorHora > 0 && (c.redNuevosUltimaHora ?? 0) >= l.redNuevosPorHora))
  ) {
    return {
      tipo: "frenar",
      estado: 429,
      codigo: "red",
      mensaje:
        "Llegan muchas consultas nuevas desde tu misma conexión. Esperá unos minutos y probá de nuevo (si tu navegador borra las cookies, dejalas activadas para este sitio), " +
        `o escribile a la ${textos.siglaSae}: ${textos.contactoSae}.`,
    };
  }
  if (l.porConversacion > 0 && c.enConversacion >= l.porConversacion) {
    return {
      tipo: "frenar",
      estado: 409,
      codigo: "conversacion",
      mensaje: `Ya van ${l.porConversacion} preguntas en esta conversación. Empezá una nueva para seguir; si no encontraste lo que buscabas, escribile a la ${textos.siglaSae}: ${textos.contactoSae}.`,
    };
  }
  // Tope global: protege de una avalancha de muchos usuarios a la vez. No frena
  // todo (antes era un 503 para todos, incluso para un "hola"): se siguen
  // contestando saludos, preguntas frecuentes y guardadas, y el modelo espera.
  if (l.globalPorMinuto > 0 && c.globalUltimoMinuto >= l.globalPorMinuto) {
    return { tipo: "seguir", sinModelo: true, motivo: "ocupado" };
  }
  if (l.topeDiarioUsd > 0 && c.gastoHoyUsd >= l.topeDiarioUsd) {
    // Sin modelo: se contestan filtros, preguntas frecuentes y guardadas; lo demás espera a mañana.
    return { tipo: "seguir", sinModelo: true, motivo: "tope_gasto" };
  }
  // El canal público usa solo su parte del tope: el equipo sigue pudiendo probar.
  if (l.topeDiarioUsd > 0 && l.canalParteTope > 0 && (c.gastoCanalHoyUsd ?? 0) >= l.topeDiarioUsd * l.canalParteTope) {
    return { tipo: "seguir", sinModelo: true, motivo: "tope_gasto" };
  }
  // Una sola red no gasta más que su parte: así una conexión no apaga el modelo para todos.
  if (l.topeDiarioUsd > 0 && l.redParteTope > 0 && (c.gastoRedHoyUsd ?? 0) >= l.topeDiarioUsd * l.redParteTope) {
    return { tipo: "seguir", sinModelo: true, motivo: "tope_red" };
  }
  if (l.modeloPorMinuto > 0 && c.modeloUltimoMinuto >= l.modeloPorMinuto) {
    // Interruptor general: lo que no necesita al modelo sigue; lo demás, en un minuto.
    return { tipo: "seguir", sinModelo: true, motivo: "ocupado" };
  }
  return { tipo: "seguir", sinModelo: false };
}

/** Lo gastado hoy, para el control final antes de llamar al modelo. */
export interface GastosHoy {
  gastoHoyUsd: number;
  gastoCanalHoyUsd: number;
  gastoRedHoyUsd: number;
}

/**
 * Control final del tope de gasto, con el gasto releído bajo el candado de gasto
 * de la organización (lib/frevi/atender.ts) y sumando lo que esta respuesta va a
 * reservar. decidirLimite() compara "lo gastado >= tope" con conteos leídos antes
 * del candado: dos consultas que leían US$ 2 con tope 3 pasaban las dos y el día
 * terminaba en 4 (lo encontró un modelo TLA-ts del tope de gasto).
 * Acá una consulta entra solo si lo gastado más su reserva no pasa el tope.
 */
export function topeConReserva(
  g: GastosHoy,
  l: Pick<Limites, "topeDiarioUsd" | "canalParteTope" | "redParteTope">,
  estimadoUsd: number,
): null | "tope_gasto" | "tope_red" {
  if (l.topeDiarioUsd <= 0) return null;
  const pasa = (gastado: number, tope: number) => gastado + estimadoUsd > tope + 1e-9;
  if (pasa(g.gastoHoyUsd, l.topeDiarioUsd)) return "tope_gasto";
  if (l.canalParteTope > 0 && pasa(g.gastoCanalHoyUsd, l.topeDiarioUsd * l.canalParteTope)) return "tope_gasto";
  if (l.redParteTope > 0 && pasa(g.gastoRedHoyUsd, l.topeDiarioUsd * l.redParteTope)) return "tope_red";
  return null;
}

export function mensajeTopeGasto(t: TextosFacultad): string {
  return `Hoy Frevi llegó a su tope de uso y no puedo armar respuestas nuevas hasta mañana. Mientras tanto, la ${t.siglaSae} te responde en ${t.contactoSae}.`;
}

export const MENSAJE_TOPE_GASTO = mensajeTopeGasto(TEXTOS_INICIALES);

/** Respuesta cuando una conexión ya usó su parte del tope de hoy (chat público). */
export function mensajeTopeRed(t: TextosFacultad): string {
  return `Desde tu conexión ya se hicieron muchas consultas hoy, así que por ahora solo puedo responder las preguntas frecuentes. Mañana seguimos; si es urgente, la ${t.siglaSae} te responde en ${t.contactoSae}.`;
}

/** Respuesta cuando el modelo está ocupado (interruptor general o la API devolvió 429/529). */
export function mensajeOcupado(t: TextosFacultad): string {
  return `Frevi está recibiendo muchas consultas en este momento. Probá de nuevo en un minuto; si es urgente, la ${t.siglaSae} te responde en ${t.contactoSae}.`;
}

export const MENSAJE_OCUPADO = mensajeOcupado(TEXTOS_INICIALES);
