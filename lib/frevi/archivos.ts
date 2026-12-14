// Lee los archivos de texto de la carpeta del asistente (datos/, faq/, pruebas/,
// instrucciones-frevi.md) y los convierte en registros. Sin dependencias: lo usan el
// importador y el corredor de pruebas, y se prueba con Vitest.

import type { FaqBase } from "./base";

export interface PruebaArchivo {
  codigo: string;
  tema: string;
  subtema: string;
  pregunta: string;
  debe_decir: string;
  no_debe: string;
}

export interface DocumentoArchivo {
  slug: string;
  titulo: string;
  tema: string;
  contenido_md: string;
}

function separarFrontMatter(texto: string): { meta: Record<string, string>; cuerpo: string } {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, cuerpo: texto };
  const meta: Record<string, string> = {};
  for (const linea of m[1].split(/\r?\n/)) {
    const i = linea.indexOf(":");
    if (i > 0) meta[linea.slice(0, i).trim()] = linea.slice(i + 1).trim();
  }
  return { meta, cuerpo: texto.slice(m[0].length) };
}

/** Texto que va como instrucciones: lo que está debajo de la primera línea "---". */
export function leerInstrucciones(texto: string): string {
  const partes = texto.split(/^---\s*$/m);
  if (partes.length < 2) throw new Error("instrucciones-frevi.md no tiene la línea --- que separa las instrucciones.");
  return partes.slice(1).join("---").trim();
}

/** Un archivo de faq/ → preguntas frecuentes. Toma el tema del encabezado del archivo. */
export function leerFaq(texto: string): FaqBase[] {
  const { meta, cuerpo } = separarFrontMatter(texto);
  const tema = meta.tema ?? "general";
  const bloques = cuerpo.split(/^## /m).slice(1);
  return bloques.map((b) => {
    const [titulo, ...resto] = b.split(/\r?\n/);
    const campos: Record<string, string> = {};
    let actual: string | null = null;
    for (const linea of resto) {
      const m = linea.match(/^(Variantes|Respuesta|Fuente|Estado|PENDIENTE):\s?(.*)$/);
      if (m) {
        actual = m[1];
        campos[actual] = m[2];
      } else if (actual && linea.trim()) {
        campos[actual] += `\n${linea}`;
      }
    }
    const aprobada = /aprobada por:\s*(?!—|-|$)\S/i.test(campos.Estado ?? "") && !/BORRADOR/i.test(campos.Estado ?? "");
    const pendiente = campos.PENDIENTE?.trim() || null;
    return {
      tema,
      pregunta: titulo.trim(),
      variantes: (campos.Variantes ?? "")
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean),
      respuesta_md: campos.Respuesta?.trim() || null,
      fuente: campos.Fuente?.trim() || null,
      pendiente,
      estado: aprobada ? "aprobada" : pendiente && !campos.Respuesta?.trim() ? "pendiente" : "borrador",
    };
  });
}

/** pruebas/preguntas.md → pruebas (bloques "### P-001 · tema · subtema"). */
export function leerPruebas(texto: string): PruebaArchivo[] {
  const bloques = texto.split(/^### /m).slice(1);
  return bloques
    .map((b) => {
      const [encabezado, ...resto] = b.split(/\r?\n/);
      const [codigo, tema = "", subtema = ""] = encabezado.split("·").map((s) => s.trim());
      const campo = (nombre: string) => {
        const linea = resto.find((l) => l.startsWith(`${nombre}:`));
        return linea ? linea.slice(nombre.length + 1).trim() : "";
      };
      return { codigo, tema, subtema, pregunta: campo("Pregunta"), debe_decir: campo("Debe decir"), no_debe: campo("No debe") };
    })
    .filter((p) => /^P-\d+$/.test(p.codigo) && p.pregunta);
}

/** Un archivo de datos/ (.md) → documento. El título sale del primer "# ". */
export function leerDocumento(nombreArchivo: string, texto: string): DocumentoArchivo {
  const slug = nombreArchivo.replace(/\.md$/, "");
  const titulo = texto.match(/^# (.+)$/m)?.[1].trim() ?? slug;
  const tema = slug.replace(/_\d{4}(-\d{2})?$/, "").replace(/_/g, " ");
  return { slug, titulo, tema, contenido_md: texto.trim() };
}
