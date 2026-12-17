// Arma el texto de la base de conocimiento que se manda al modelo como bloque fijo
// (cacheado). Tiene que ser determinista: mismo contenido, mismo texto, byte por
// byte; si no, el caché de prompts no se aprovecha.

/** Quién emite el dato y a quién aplica (db/frevi/007). Sin esto: de la facultad. */
export interface Procedencia {
  emisor?: "facultad" | "rectorado";
  alcance?: string[];
}

export interface DocumentoBase extends Procedencia {
  slug: string;
  titulo: string;
  estado: string; // borrador | revisado | vencido
  contenido_md: string;
}

export interface FaqBase extends Procedencia {
  tema: string;
  pregunta: string;
  variantes: string[];
  respuesta_md: string | null;
  fuente: string | null;
  pendiente: string | null;
  estado: string; // borrador | pendiente | aprobada
}

const escaparAtributo = (s: string) => s.replace(/"/g, "'");

/**
 * Atributos de procedencia. Lo de la facultad no lleva nada (así la base de
 * una facultad sin datos de rectorado queda igual que antes, byte por byte).
 */
function atributosProcedencia(p: Procedencia): string {
  if (p.emisor !== "rectorado") return "";
  const alcance = p.alcance?.length ? [...p.alcance].sort().join(",") : "todas";
  return ` emisor="rectorado" alcance="${escaparAtributo(alcance)}"`;
}

const esRectorado = (p: Procedencia) => p.emisor === "rectorado";

/**
 * `perfilMd`: bloque fijo del perfil de la facultad (lib/frevi/perfil.ts,
 * perfilAMd), que va primero. Sin él, la base queda como antes.
 */
export function armarBaseMd(documentos: DocumentoBase[], faqs: FaqBase[], perfilMd?: string): string {
  // Mismo slug en la facultad y en rectorado: primero el de la facultad.
  const docs = [...documentos]
    .sort(
      (a, b) =>
        a.slug.localeCompare(b.slug, "es") ||
        Number(esRectorado(a)) - Number(esRectorado(b)) ||
        a.titulo.localeCompare(b.titulo, "es"),
    )
    .map(
      (d) =>
        `<documento archivo="${escaparAtributo(d.slug)}.md" titulo="${escaparAtributo(d.titulo)}" estado="${d.estado}"${atributosProcedencia(d)}>\n` +
        `${d.contenido_md.trim()}\n</documento>`,
    );

  const faqsOrdenadas = [...faqs]
    .filter((f) => f.estado !== "archivada")
    .sort(
      (a, b) =>
        a.tema.localeCompare(b.tema, "es") ||
        a.pregunta.localeCompare(b.pregunta, "es") ||
        Number(esRectorado(a)) - Number(esRectorado(b)),
    );

  const bloquesFaq = faqsOrdenadas.map((f) => {
    const lineas = [
      `<pregunta_frecuente tema="${escaparAtributo(f.tema)}" estado="${f.estado}"${atributosProcedencia(f)}>`,
      `Pregunta: ${f.pregunta}`,
    ];
    if (f.variantes.length) lineas.push(`Variantes: ${f.variantes.join(", ")}`);
    if (f.respuesta_md) lineas.push(`Respuesta: ${f.respuesta_md.trim()}`);
    if (f.fuente) lineas.push(`Fuente: ${f.fuente}`);
    if (f.pendiente) lineas.push(`PENDIENTE: ${f.pendiente}`);
    lineas.push("</pregunta_frecuente>");
    return lineas.join("\n");
  });

  const hayRectorado = documentos.some(esRectorado) || faqsOrdenadas.some(esRectorado);

  return [
    "<base_de_informacion>",
    ...(perfilMd ? [perfilMd.trim()] : []),
    ...(hayRectorado
      ? [
          'Los datos con emisor="rectorado" son de rectorado de la UTN y valen para esta facultad. ' +
            "Si un dato de rectorado y uno de la facultad se contradicen, decí los dos y derivá a la secretaría que atiende a Frevi.",
        ]
      : []),
    ...docs,
    "<preguntas_frecuentes>",
    "Solo las de estado \"aprobada\" tienen prioridad sobre los documentos. Las de estado \"borrador\" son como cualquier otro dato de la base.",
    ...bloquesFaq,
    "</preguntas_frecuentes>",
    "</base_de_informacion>",
  ].join("\n\n");
}
