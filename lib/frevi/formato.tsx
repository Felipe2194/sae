import { Fragment, type ReactNode } from "react";

// Formato mínimo para las respuestas de Frevi: el modelo marca la negrita con
// **texto** (markdown) y pasa links sueltos. Se arma con elementos de React,
// nunca con HTML crudo, así que el texto del modelo no puede inyectar nada.
// Mientras la respuesta llega por partes, un ** sin cerrar se muestra tal cual
// hasta que aparece el que lo cierra.

const NEGRITA = /\*\*([^*\n]+?)\*\*/g;
const LINK = /https?:\/\/[^\s<>()]+[^\s<>().,;:!?"'»]/g;

// Solo se vuelven clickeables los links de la propia facultad. Un link a
// cualquier otro dominio se muestra como texto, no como enlace: así el modelo (o
// algo colado en la base) no puede meter un link de phishing. Se rechaza también
// la parte de usuario de la URL ("https://utn.edu.ar@malicioso.com": el host real
// es malicioso.com), un truco clásico para disfrazar el destino.
function enlacePermitido(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  if (u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return host === "utn.edu.ar" || host.endsWith(".utn.edu.ar");
}

function conLinks(texto: string, clave: string): ReactNode[] {
  const partes: ReactNode[] = [];
  let desde = 0;
  for (const m of texto.matchAll(LINK)) {
    if (m.index > desde) partes.push(texto.slice(desde, m.index));
    if (enlacePermitido(m[0])) {
      partes.push(
        <a
          key={`${clave}-${m.index}`}
          href={m[0]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary break-all underline underline-offset-2"
        >
          {m[0]}
        </a>,
      );
    } else {
      // Dominio no permitido: se muestra el texto tal cual, sin enlace.
      partes.push(m[0]);
    }
    desde = m.index + m[0].length;
  }
  if (desde < texto.length) partes.push(texto.slice(desde));
  return partes;
}

export function TextoFrevi({ texto }: { texto: string }) {
  const partes: ReactNode[] = [];
  let desde = 0;
  for (const m of texto.matchAll(NEGRITA)) {
    if (m.index > desde) partes.push(...conLinks(texto.slice(desde, m.index), `t${desde}`));
    partes.push(<strong key={`b${m.index}`}>{conLinks(m[1], `b${m.index}`)}</strong>);
    desde = m.index + m[0].length;
  }
  if (desde < texto.length) partes.push(...conLinks(texto.slice(desde), `t${desde}`));
  return (
    <>
      {partes.map((p, i) => (
        <Fragment key={i}>{p}</Fragment>
      ))}
    </>
  );
}
