// Motivos para marcar una respuesta de Frevi como mal. Archivo aparte para
// poder usarlo en el navegador sin traer código de la base.
// Tienen que coincidir con el check de frevi_feedback.tipo_problema (db/frevi/002).

export const TIPOS_PROBLEMA = {
  falta_dato: "Le falta un dato",
  dato_viejo: "Dato viejo o vencido",
  dato_mal_cargado: "Dato mal cargado en la base",
  razono_mal: "Razonó mal (correlativas, fechas)",
  invento: "Inventó algo",
  no_derivo_bien: "No derivó a quien correspondía",
  no_pertinente: "No responde lo que se preguntó",
  muy_largo: "Muy larga o confusa",
  tono: "Tono",
  otro: "Otro",
} as const;
export type TipoProblema = keyof typeof TIPOS_PROBLEMA;

/** Temas de las preguntas frecuentes (los mismos que usa la bandeja de revisión). */
export const TEMAS = ["correlativas", "calendario", "becas", "tramites", "reglamento", "contactos", "otro"] as const;
export type Tema = (typeof TEMAS)[number];

// Palabras que delatan el tema. Se mira en orden: la primera que aparece gana.
const PISTAS: [Tema, RegExp][] = [
  ["correlativas", /correlativ|regularizad|para (cursar|rendir)/],
  ["becas", /beca|residencia|progresar|belgrano|comedor|ayuda econ/],
  ["calendario", /calendario|fecha|turno|mesa|inscripci[oó]n a (examen|final)|cuatrimestre|receso|feriado|cu[aá]ndo (empieza|arranca|termina)/],
  ["reglamento", /reglamento|regularidad|aplazo|promoci|asistencia|ordenanza|recursar/],
  ["contactos", /horario|atiende|interno|tel[eé]fono|mail|correo|d[oó]nde (queda|est[aá])|oficina|bedel[ií]a|secretar[ií]a/],
  ["tramites", /certificado|constancia|tr[aá]mite|equivalencia|t[ií]tulo|anal[ií]tico|pase|libre deuda|formulario/],
];

/** Tema más probable de una pregunta, para no tener que elegirlo a mano. Se puede cambiar antes de publicar. */
export function adivinarTema(pregunta: string): Tema {
  const p = pregunta.toLowerCase();
  return PISTAS.find(([, re]) => re.test(p))?.[0] ?? "otro";
}
