import type { ReactNode } from "react";

// Markdown mínimo para el bloc de notas: títulos (#, ##, ###), listas con
// - / * / 1., casillas (- [ ] / - [x]), citas (>), separador (---), y en
// línea **negrita**, *cursiva*, ~~tachado~~, `código` y enlaces. No usa
// dangerouslySetInnerHTML: arma elementos de React, así que el texto nunca
// se interpreta como HTML.

export type Bloque =
  | { tipo: "titulo"; nivel: 1 | 2 | 3; texto: string }
  | {
      tipo: "item";
      marca: "punto" | "numero" | "casilla";
      numero?: string;
      hecha?: boolean;
      sangria: number;
      texto: string;
      // Línea del texto original: la casilla la usa para tildarse.
      linea: number;
    }
  | { tipo: "cita"; texto: string }
  | { tipo: "separador" }
  | { tipo: "parrafo"; lineas: string[] }
  | { tipo: "vacio" };

const RE_TITULO = /^(#{1,3})\s+(.*)$/;
const RE_CASILLA = /^(\s*)[-*+]\s+\[( |x|X)\]\s?(.*)$/;
const RE_PUNTO = /^(\s*)[-*+]\s+(.*)$/;
const RE_NUMERO = /^(\s*)(\d+)[.)]\s+(.*)$/;
const RE_SEPARADOR = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;
const RE_CITA = /^>\s?(.*)$/;

function sangria(espacios: string) {
  // Dos espacios (o un tab) por nivel, hasta 4 niveles.
  const ancho = espacios.replace(/\t/g, "  ").length;
  return Math.min(Math.floor(ancho / 2), 4);
}

export function parsearMarkdown(texto: string): Bloque[] {
  const bloques: Bloque[] = [];
  const lineas = texto.replace(/\r\n?/g, "\n").split("\n");

  lineas.forEach((linea, i) => {
    let m: RegExpMatchArray | null;
    if (RE_SEPARADOR.test(linea)) {
      bloques.push({ tipo: "separador" });
    } else if ((m = linea.match(RE_TITULO))) {
      bloques.push({
        tipo: "titulo",
        nivel: m[1].length as 1 | 2 | 3,
        texto: m[2],
      });
    } else if ((m = linea.match(RE_CASILLA))) {
      bloques.push({
        tipo: "item",
        marca: "casilla",
        hecha: m[2] !== " ",
        sangria: sangria(m[1]),
        texto: m[3],
        linea: i,
      });
    } else if ((m = linea.match(RE_PUNTO))) {
      bloques.push({
        tipo: "item",
        marca: "punto",
        sangria: sangria(m[1]),
        texto: m[2],
        linea: i,
      });
    } else if ((m = linea.match(RE_NUMERO))) {
      bloques.push({
        tipo: "item",
        marca: "numero",
        numero: m[2],
        sangria: sangria(m[1]),
        texto: m[3],
        linea: i,
      });
    } else if ((m = linea.match(RE_CITA))) {
      bloques.push({ tipo: "cita", texto: m[1] });
    } else if (linea.trim() === "") {
      bloques.push({ tipo: "vacio" });
    } else {
      const anterior = bloques[bloques.length - 1];
      if (anterior?.tipo === "parrafo") anterior.lineas.push(linea);
      else bloques.push({ tipo: "parrafo", lineas: [linea] });
    }
  });

  return bloques;
}

// Tilda o destilda la casilla de una línea. Si la línea no es una casilla
// devuelve el texto sin cambios.
export function alternarCasilla(texto: string, linea: number): string {
  const lineas = texto.split("\n");
  const actual = lineas[linea];
  if (actual === undefined) return texto;
  lineas[linea] = actual.replace(
    /^(\s*[-*+]\s+)\[( |x|X)\]/,
    (_, inicio: string, marca: string) => `${inicio}[${marca === " " ? "x" : " "}]`,
  );
  return lineas.join("\n");
}

// --- En línea ---------------------------------------------------------------

const RE_EN_LINEA =
  /(`[^`\n]+`)|(\*\*[^*\n]+\*\*|__[^_\n]+__)|(~~[^~\n]+~~)|(\*[^*\s][^*\n]*\*|_[^_\s][^_\n]*_)|(\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

function enLinea(texto: string, clave: string): ReactNode[] {
  const nodos: ReactNode[] = [];
  let ultimo = 0;
  let n = 0;
  for (const m of texto.matchAll(RE_EN_LINEA)) {
    const inicio = m.index ?? 0;
    if (inicio > ultimo) nodos.push(texto.slice(ultimo, inicio));
    const k = `${clave}-${n++}`;
    const [todo, codigo, negrita, tachado, cursiva, enlace, url] = m;
    if (codigo) {
      nodos.push(
        <code key={k} className="bg-muted rounded px-1 py-0.5 font-mono text-[0.85em]">
          {codigo.slice(1, -1)}
        </code>,
      );
    } else if (negrita) {
      nodos.push(
        <strong key={k} className="font-semibold">
          {enLinea(negrita.slice(2, -2), k)}
        </strong>,
      );
    } else if (tachado) {
      nodos.push(
        <s key={k} className="text-muted-foreground">
          {enLinea(tachado.slice(2, -2), k)}
        </s>,
      );
    } else if (cursiva) {
      nodos.push(<em key={k}>{enLinea(cursiva.slice(1, -1), k)}</em>);
    } else if (enlace) {
      const cierre = enlace.indexOf("](");
      nodos.push(
        <a
          key={k}
          href={enlace.slice(cierre + 2, -1)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-2"
        >
          {enlace.slice(1, cierre)}
        </a>,
      );
    } else if (url) {
      nodos.push(
        <a
          key={k}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary break-all underline underline-offset-2"
        >
          {url}
        </a>,
      );
    } else {
      nodos.push(todo);
    }
    ultimo = inicio + todo.length;
  }
  if (ultimo < texto.length) nodos.push(texto.slice(ultimo));
  return nodos;
}

// --- Render -----------------------------------------------------------------

type PropsMarkdown = {
  texto: string;
  // Si se pasa, las casillas se pueden tildar con un clic.
  onAlternarCasilla?: (linea: number) => void;
};

export function MarkdownSimple({ texto, onAlternarCasilla }: PropsMarkdown) {
  const bloques = parsearMarkdown(texto);
  const salida: ReactNode[] = [];
  let items: ReactNode[] = [];

  function cerrarLista(clave: number) {
    if (items.length === 0) return;
    salida.push(
      <ul key={`l${clave}`} className="flex flex-col gap-0.5">
        {items}
      </ul>,
    );
    items = [];
  }

  bloques.forEach((b, i) => {
    if (b.tipo === "item") {
      const margen = { marginLeft: `${b.sangria * 1.25}rem` };
      if (b.marca === "casilla") {
        items.push(
          <li key={i} className="flex items-start gap-2" style={margen}>
            <input
              type="checkbox"
              checked={b.hecha}
              disabled={!onAlternarCasilla}
              onChange={() => onAlternarCasilla?.(b.linea)}
              onClick={(e) => e.stopPropagation()}
              aria-label={b.texto || "Casilla"}
              className="accent-primary mt-[0.3em] size-4 shrink-0 cursor-pointer"
            />
            <span className={b.hecha ? "text-muted-foreground line-through" : undefined}>
              {enLinea(b.texto, `i${i}`)}
            </span>
          </li>,
        );
      } else {
        items.push(
          <li key={i} className="flex items-start gap-2" style={margen}>
            <span
              aria-hidden
              className="text-muted-foreground w-4 shrink-0 text-center tabular-nums"
            >
              {b.marca === "numero" ? `${b.numero}.` : "•"}
            </span>
            <span className="min-w-0">{enLinea(b.texto, `i${i}`)}</span>
          </li>,
        );
      }
      return;
    }

    cerrarLista(i);
    switch (b.tipo) {
      case "titulo": {
        const clases = {
          1: "text-lg font-bold mt-2 first:mt-0",
          2: "text-base font-semibold mt-2 first:mt-0",
          3: "text-sm font-semibold uppercase tracking-wide text-muted-foreground mt-2 first:mt-0",
        }[b.nivel];
        const Tag = (`h${b.nivel + 2}`) as "h3" | "h4" | "h5";
        salida.push(
          <Tag key={i} className={clases}>
            {enLinea(b.texto, `t${i}`)}
          </Tag>,
        );
        break;
      }
      case "cita":
        salida.push(
          <blockquote
            key={i}
            className="border-muted-foreground/30 text-muted-foreground border-l-2 pl-3 italic"
          >
            {enLinea(b.texto, `c${i}`)}
          </blockquote>,
        );
        break;
      case "separador":
        salida.push(<hr key={i} className="border-border my-1" />);
        break;
      case "parrafo":
        salida.push(
          <p key={i} className="break-words">
            {b.lineas.map((l, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {enLinea(l, `p${i}-${j}`)}
              </span>
            ))}
          </p>,
        );
        break;
      case "vacio":
        salida.push(<div key={i} aria-hidden className="h-2" />);
        break;
    }
  });
  cerrarLista(bloques.length);

  return <div className="flex flex-col gap-1 text-sm leading-relaxed">{salida}</div>;
}
