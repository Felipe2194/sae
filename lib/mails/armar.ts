// Arma el mail final (asunto + HTML + texto) de una plantilla para un
// alumno. Puro: lo usan la vista previa del editor (navegador) y el envío
// (servidor), así lo que se ve es exactamente lo que sale.

import { armar, textoAHtml, textoPlano, type Contexto } from "./plantilla";

export type FuentePlantilla = { asunto: string; cuerpo: string };

export type MailArmado = {
  asunto: string;
  texto: string;
  html: string;
  faltantes: string[];
};

export function armarMail(p: FuentePlantilla, contexto: Contexto): MailArmado {
  const a = armar(p.asunto, contexto);
  const c = armar(p.cuerpo, contexto);
  return {
    // El asunto es una sola línea.
    asunto: textoPlano(a.texto).replace(/\s+/g, " ").trim().slice(0, 250),
    texto: textoPlano(c.texto),
    html: textoAHtml(c.texto),
    faltantes: [...new Set([...a.faltantes, ...c.faltantes])].sort(),
  };
}
