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
