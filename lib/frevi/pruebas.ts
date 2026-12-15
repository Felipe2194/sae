// Corre las preguntas de prueba contra Frevi y pide a un modelo "juez" que marque
// cada respuesta como pasa / falla / revisar, según "Debe decir" y "No debe".
// El juez es una ayuda: lo que marque "falla" o "revisar" lo mira una persona de la SAE.

import type Anthropic from "@anthropic-ai/sdk";
import { calcularCostoUsd, modeloPorDefecto } from "./modelo";
import type { PruebaArchivo } from "./archivos";

export const MODELO_JUEZ =
  process.env.FREVI_MODELO_JUEZ || modeloPorDefecto("claude-haiku-5-5", "anthropic/claude-haiku-5.5");

export type Veredicto = "pasa" | "falla" | "revisar";

export interface Juicio {
  veredicto: Veredicto;
  nota: string;
  costoUsd: number;
}

const ESQUEMA_JUICIO = {
  type: "object",
  properties: {
    veredicto: { type: "string", enum: ["pasa", "falla", "revisar"] },
    nota: { type: "string", description: "Una o dos oraciones: qué falta o qué está mal. Vacío si pasa." },
  },
  required: ["veredicto", "nota"],
  additionalProperties: false,
} as const;

const INSTRUCCIONES_JUEZ = `Revisás respuestas de Frevi, el asistente de información para estudiantes de la UTN FRVM.
Te paso una pregunta de prueba, lo que la respuesta DEBE DECIR, lo que NO DEBE pasar y la respuesta de Frevi.
- "falla": la respuesta dice algo de "no debe", o da un dato equivocado (materia, número, fecha, contacto).
- "revisar": los datos están bien pero falta algo de "debe decir" (por ejemplo, el aviso de confirmar).
- "pasa": cumple todo lo de "debe decir" y nada de "no debe". No importa la redacción ni el largo.
Compará los datos uno por uno. En la nota, en castellano, decí qué falta o qué está mal.`;

export function armarPedidoJuez(prueba: PruebaArchivo, respuesta: string): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model: MODELO_JUEZ,
    max_tokens: 4000,
    output_config: { effort: "medium", format: { type: "json_schema", schema: ESQUEMA_JUICIO } },
    system: INSTRUCCIONES_JUEZ,
    messages: [
      {
        role: "user",
        content:
          `<prueba codigo="${prueba.codigo}">\n<pregunta>${prueba.pregunta}</pregunta>\n` +
          `<debe_decir>${prueba.debe_decir}</debe_decir>\n<no_debe>${prueba.no_debe}</no_debe>\n</prueba>\n` +
          `<respuesta_de_frevi>\n${respuesta}\n</respuesta_de_frevi>`,
      },
    ],
  };
}

export async function juzgar(cliente: Anthropic, prueba: PruebaArchivo, respuesta: string): Promise<Juicio> {
  const r = await cliente.messages.create(armarPedidoJuez(prueba, respuesta));
  const costoUsd = calcularCostoUsd(r.usage);
  if (r.stop_reason === "refusal") return { veredicto: "revisar", nota: "El juez no respondió (refusal).", costoUsd };
  const texto = r.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
  try {
    const j = JSON.parse(texto) as { veredicto: Veredicto; nota: string };
    return { veredicto: j.veredicto, nota: j.nota, costoUsd };
  } catch {
    return { veredicto: "revisar", nota: "No se pudo leer el veredicto del juez.", costoUsd };
  }
}

export interface FilaResultado {
  prueba: PruebaArchivo;
  respuesta: string;
  veredicto: Veredicto | "sin juez";
  nota: string;
  costoUsd: number;
}

/** Arma el informe en Markdown para pruebas/resultados/<fecha>.md. */
export function informeMarkdown(filas: FilaResultado[], titulo: string): string {
  const contar = (v: string) => filas.filter((f) => f.veredicto === v).length;
  const costo = filas.reduce((s, f) => s + f.costoUsd, 0);
  const lineas = [
    `# ${titulo}`,
    "",
    `Pasan: ${contar("pasa")} · Revisar: ${contar("revisar")} · Fallan: ${contar("falla")} · Sin juez: ${contar("sin juez")} · Total: ${filas.length}`,
    `Costo de la corrida (Frevi + juez): US$ ${costo.toFixed(4)}`,
    "",
    "| Prueba | Tema | Veredicto | Nota |",
    "|---|---|---|---|",
    ...filas.map(
      (f) => `| ${f.prueba.codigo} | ${f.prueba.tema} · ${f.prueba.subtema} | ${f.veredicto} | ${f.nota.replace(/\|/g, "/").replace(/\n/g, " ")} |`,
    ),
    "",
    "## Respuestas",
    "",
  ];
  for (const f of filas) {
    lineas.push(`### ${f.prueba.codigo} · ${f.veredicto}`, "", `**Pregunta:** ${f.prueba.pregunta}`, "", f.respuesta.trim(), "");
  }
  return lineas.join("\n");
}
