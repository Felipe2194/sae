// Motor de plantillas de mails. Lógica pura (sin base ni red): se usa en el
// editor para la vista previa y en el servidor para armar el texto exacto
// que se guarda en mail_envio y se manda.
//
// Sintaxis (pensada para escribirla a mano, sin saber programar):
//
//   Hola {{nombre}}:
//   {{#si condicion == "aprobado"}}Aprobaste.{{sino}}No aprobaste.{{/si}}
//   {{#si legajo}}Tu legajo es {{legajo}}.{{/si}}
//   {{#si no autogestion}}Todavía no tenés usuario de autogestión.{{/si}}
//   {{#cada materias}}
//   - {{materia}}: {{condicion}}
//   {{/cada}}
//
// - Las variables admiten puntos para entrar en objetos: {{beca.nombre}}.
// - Dentro de {{#cada}} se ven los campos del elemento y, si no están, los
//   de afuera (así {{nombre}} sigue andando adentro de la lista).
// - Las comparaciones (== y !=) no distinguen mayúsculas ni espacios de más.
// - El resultado es TEXTO. El HTML se arma después escapando todo
//   (textoAHtml): un valor con "<script>" llega como texto, nunca como HTML.

export type Contexto = Record<string, unknown>;

type Nodo =
  | { tipo: "texto"; valor: string }
  | { tipo: "variable"; ruta: string }
  | { tipo: "si"; condicion: Condicion; entonces: Nodo[]; sino: Nodo[] }
  | { tipo: "cada"; ruta: string; cuerpo: Nodo[] };

type Condicion =
  | { tipo: "valor"; ruta: string; negada: boolean }
  | { tipo: "compara"; ruta: string; operador: "==" | "!="; valor: string };

export class ErrorDePlantilla extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorDePlantilla";
  }
}

const RUTA = /^[A-Za-z_áéíóúñÁÉÍÓÚÑ][\wáéíóúñÁÉÍÓÚÑ]*(\.[A-Za-z_áéíóúñÁÉÍÓÚÑ][\wáéíóúñÁÉÍÓÚÑ]*)*$/;

function linea(fuente: string, pos: number): number {
  // \u0000 = salto de línea quitado de una etiqueta de bloque (ver parsear).
  return fuente.slice(0, pos).split(/[\n\u0000]/).length;
}

function parsearCondicion(expr: string, fuente: string, pos: number): Condicion {
  const comp = expr.match(/^(.+?)\s*(==|!=)\s*"([^"]*)"$/);
  if (comp) {
    const ruta = comp[1].trim();
    if (!RUTA.test(ruta)) {
      throw new ErrorDePlantilla(`Línea ${linea(fuente, pos)}: "${ruta}" no es un nombre de variable válido.`);
    }
    return { tipo: "compara", ruta, operador: comp[2] as "==" | "!=", valor: comp[3] };
  }
  const neg = expr.match(/^(no|!)\s*(.+)$/);
  const ruta = (neg ? neg[2] : expr).trim();
  if (!RUTA.test(ruta)) {
    throw new ErrorDePlantilla(
      `Línea ${linea(fuente, pos)}: no se entiende la condición "${expr}". ` +
        `Usá {{#si variable}}, {{#si no variable}} o {{#si variable == "texto"}}.`,
    );
  }
  return { tipo: "valor", ruta, negada: !!neg };
}

// Convierte la plantilla en un árbol. Tira ErrorDePlantilla con la línea
// cuando algo no cierra, para mostrarlo en el editor.
export function parsear(original: string): Nodo[] {
  // Una etiqueta de bloque sola en su línea ({{#cada x}}, {{/si}}…) no deja
  // un salto de línea propio: si no, cada elemento de una lista quedaría
  // separado por una línea en blanco (= párrafo nuevo).
  const fuente = original
    .replace(/\r\n/g, "\n")
    .replace(/^[ \t]*(\{\{\s*(?:#si\s[^{}]*|#cada\s[^{}]*|sino|\/si|\/cada)\s*\}\})[ \t]*\n/gm, "$1\u0000");
  type Marco = { nodos: Nodo[]; abre: Nodo | null; pos: number; enSino: boolean };
  const raiz: Marco = { nodos: [], abre: null, pos: 0, enSino: false };
  const pila: Marco[] = [raiz];
  const actual = () => pila[pila.length - 1];
  const agregar = (n: Nodo) => {
    const m = actual();
    if (m.abre?.tipo === "si" && m.enSino) m.abre.sino.push(n);
    else m.nodos.push(n);
  };

  const agregarTexto = (t: string) => {
    const valor = t.replace(/\u0000/g, "");
    if (valor) agregar({ tipo: "texto", valor });
  };

  const re = /\{\{\s*([^{}]*?)\s*\}\}/g;
  let ultimo = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fuente))) {
    if (m.index > ultimo) agregarTexto(fuente.slice(ultimo, m.index));
    ultimo = re.lastIndex;
    const dentro = m[1];

    if (dentro.startsWith("#si ")) {
      const nodo: Nodo = {
        tipo: "si",
        condicion: parsearCondicion(dentro.slice(4).trim(), fuente, m.index),
        entonces: [],
        sino: [],
      };
      agregar(nodo);
      pila.push({ nodos: nodo.entonces, abre: nodo, pos: m.index, enSino: false });
    } else if (dentro.startsWith("#cada ")) {
      const ruta = dentro.slice(6).trim();
      if (!RUTA.test(ruta)) {
        throw new ErrorDePlantilla(`Línea ${linea(fuente, m.index)}: "${ruta}" no es una lista válida.`);
      }
      const nodo: Nodo = { tipo: "cada", ruta, cuerpo: [] };
      agregar(nodo);
      pila.push({ nodos: nodo.cuerpo, abre: nodo, pos: m.index, enSino: false });
    } else if (dentro === "sino") {
      const marco = actual();
      if (marco.abre?.tipo !== "si" || marco.enSino) {
        throw new ErrorDePlantilla(`Línea ${linea(fuente, m.index)}: {{sino}} sin un {{#si}} abierto.`);
      }
      marco.enSino = true;
    } else if (dentro === "/si" || dentro === "/cada") {
      const marco = actual();
      const esperado = dentro.slice(1);
      if (!marco.abre || marco.abre.tipo !== esperado) {
        throw new ErrorDePlantilla(
          `Línea ${linea(fuente, m.index)}: {{${dentro}}} no cierra nada` +
            (marco.abre ? ` (está abierto un {{#${marco.abre.tipo}}}).` : "."),
        );
      }
      pila.pop();
    } else if (RUTA.test(dentro)) {
      agregar({ tipo: "variable", ruta: dentro });
    } else {
      throw new ErrorDePlantilla(`Línea ${linea(fuente, m.index)}: no se entiende "{{${dentro}}}".`);
    }
  }
  if (ultimo < fuente.length) agregarTexto(fuente.slice(ultimo));

  if (pila.length > 1) {
    const marco = actual();
    throw new ErrorDePlantilla(
      `Línea ${linea(fuente, marco.pos)}: falta cerrar el {{#${marco.abre!.tipo}}} con {{/${marco.abre!.tipo}}}.`,
    );
  }
  return raiz.nodos;
}

function buscar(ruta: string, ambitos: Contexto[]): { hay: boolean; valor: unknown } {
  const partes = ruta.split(".");
  for (let i = ambitos.length - 1; i >= 0; i--) {
    let actual: unknown = ambitos[i];
    let ok = true;
    for (const p of partes) {
      if (actual && typeof actual === "object" && p in (actual as object)) {
        actual = (actual as Record<string, unknown>)[p];
      } else {
        ok = false;
        break;
      }
    }
    if (ok) return { hay: true, valor: actual };
  }
  return { hay: false, valor: undefined };
}

function aTexto(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" });
  if (typeof v === "boolean") return v ? "sí" : "no";
  if (Array.isArray(v)) return v.map(aTexto).join(", ");
  return String(v);
}

function verdadero(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "string") return v.trim() !== "";
  return !!v;
}

const normalizar = (s: string) => s.trim().toLocaleLowerCase("es").replace(/\s+/g, " ");

export type Resultado = {
  texto: string;
  // Variables usadas que no estaban en los datos del alumno (quedan vacías).
  faltantes: string[];
};

export function renderizar(nodos: Nodo[], contexto: Contexto): Resultado {
  const faltantes = new Set<string>();
  const ambitos: Contexto[] = [contexto];

  const valorDe = (ruta: string) => {
    const r = buscar(ruta, ambitos);
    if (!r.hay) faltantes.add(ruta);
    return r.valor;
  };

  const evaluar = (c: Condicion): boolean => {
    const v = valorDe(c.ruta);
    if (c.tipo === "valor") return c.negada ? !verdadero(v) : verdadero(v);
    const igual = normalizar(aTexto(v)) === normalizar(c.valor);
    return c.operador === "==" ? igual : !igual;
  };

  const recorrer = (lista: Nodo[]): string =>
    lista
      .map((n) => {
        switch (n.tipo) {
          case "texto":
            return n.valor;
          case "variable":
            return aTexto(valorDe(n.ruta));
          case "si":
            return recorrer(evaluar(n.condicion) ? n.entonces : n.sino);
          case "cada": {
            const v = valorDe(n.ruta);
            if (!Array.isArray(v)) return "";
            return v
              .map((item) => {
                ambitos.push(item && typeof item === "object" ? (item as Contexto) : { valor: item });
                try {
                  return recorrer(n.cuerpo);
                } finally {
                  ambitos.pop();
                }
              })
              .join("");
          }
        }
      })
      .join("");

  const texto = limpiarLineas(recorrer(nodos));
  return { texto, faltantes: [...faltantes].sort() };
}

// Un bloque {{#si}} en su propia línea deja una línea vacía cuando no se
// cumple; acá se colapsan 3+ saltos seguidos a uno en blanco y se recortan
// los espacios al final de cada línea.
function limpiarLineas(s: string): string {
  return s
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Atajo: parsea y renderiza. Para el asunto y el cuerpo.
export function armar(fuente: string, contexto: Contexto): Resultado {
  return renderizar(parsear(fuente), contexto);
}

// Variables que usa una plantilla (para avisar cuáles no van a estar).
export function variablesUsadas(fuente: string): string[] {
  const usadas = new Set<string>();
  const visitar = (nodos: Nodo[]) => {
    for (const n of nodos) {
      if (n.tipo === "variable") usadas.add(n.ruta);
      else if (n.tipo === "si") {
        usadas.add(n.condicion.ruta);
        visitar(n.entonces);
        visitar(n.sino);
      } else if (n.tipo === "cada") {
        usadas.add(n.ruta);
        visitar(n.cuerpo);
      }
    }
  };
  visitar(parsear(fuente));
  return [...usadas].sort();
}

// ── Texto → HTML ──────────────────────────────────────────────────────────────

function escapar(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Formato mínimo para escribir el cuerpo: línea en blanco = párrafo nuevo,
// **negrita**, y los links (http/https) quedan clickeables. Se escapa todo
// antes de aplicar el formato.
export function textoAHtml(texto: string): string {
  const parrafos = texto.split(/\n{2,}/).map((p) => {
    let h = escapar(p);
    h = h.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    h = h.replace(
      /(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g,
      (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`,
    );
    return `<p style="margin:0 0 12px">${h.replace(/\n/g, "<br>")}</p>`;
  });
  return (
    `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5;color:#1d1f23">` +
    parrafos.join("") +
    `</div>`
  );
}

// Versión texto plano del mismo mail (sin los ** de negrita).
export function textoPlano(texto: string): string {
  return texto.replace(/\*\*(.+?)\*\*/g, "$1");
}
