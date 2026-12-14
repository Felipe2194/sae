// Arma el texto de la base de conocimiento que se manda al modelo como bloque fijo
// (cacheado). Tiene que ser determinista: mismo contenido, mismo texto, byte por
// byte; si no, el caché de prompts no se aprovecha.

export interface DocumentoBase {
  slug: string;
  titulo: string;
  estado: string; // borrador | revisado | vencido
  contenido_md: string;
}

export interface FaqBase {
  tema: string;
  pregunta: string;
  variantes: string[];
  respuesta_md: string | null;
  fuente: string | null;
  pendiente: string | null;
  estado: string; // borrador | pendiente | aprobada
}

const escaparAtributo = (s: string) => s.replace(/"/g, "'");

export function armarBaseMd(documentos: DocumentoBase[], faqs: FaqBase[]): string {
  const docs = [...documentos]
    .sort((a, b) => a.slug.localeCompare(b.slug, "es"))
    .map(
      (d) =>
        `<documento archivo="${escaparAtributo(d.slug)}.md" titulo="${escaparAtributo(d.titulo)}" estado="${d.estado}">\n` +
        `${d.contenido_md.trim()}\n</documento>`,
    );

  const faqsOrdenadas = [...faqs]
    .filter((f) => f.estado !== "archivada")
    .sort((a, b) => a.tema.localeCompare(b.tema, "es") || a.pregunta.localeCompare(b.pregunta, "es"));

  const bloquesFaq = faqsOrdenadas.map((f) => {
    const lineas = [`<pregunta_frecuente tema="${escaparAtributo(f.tema)}" estado="${f.estado}">`, `Pregunta: ${f.pregunta}`];
    if (f.variantes.length) lineas.push(`Variantes: ${f.variantes.join(", ")}`);
    if (f.respuesta_md) lineas.push(`Respuesta: ${f.respuesta_md.trim()}`);
    if (f.fuente) lineas.push(`Fuente: ${f.fuente}`);
    if (f.pendiente) lineas.push(`PENDIENTE: ${f.pendiente}`);
    lineas.push("</pregunta_frecuente>");
    return lineas.join("\n");
  });

  return [
    "<base_de_informacion>",
    ...docs,
    "<preguntas_frecuentes>",
    "Solo las de estado \"aprobada\" tienen prioridad sobre los documentos. Las de estado \"borrador\" son como cualquier otro dato de la base.",
    ...bloquesFaq,
    "</preguntas_frecuentes>",
    "</base_de_informacion>",
  ].join("\n\n");
}
