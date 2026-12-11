// Importación del Excel del Seminario (lógica pura, la usan el diálogo y el
// servidor). Cada fila es un ingresante: datos personales, tipo, comisión,
// autogestión y, opcionalmente, una columna por evaluación con su nota.
// Las columnas se detectan por el encabezado y se pueden corregir a mano.

import { normalizarDni, separarApellidoNombre, textoCelda, type Celda } from "@/lib/becas/importacion";

export type CampoSeminario =
  | "dni"
  | "apellido_nombre"
  | "apellido"
  | "nombre"
  | "legajo"
  | "carrera"
  | "email"
  | "telefono"
  | "tipo"
  | "comision"
  | "autogestion";

export const CAMPOS_SEMINARIO: { campo: CampoSeminario; label: string }[] = [
  { campo: "dni", label: "DNI" },
  { campo: "apellido_nombre", label: "Apellido y nombre (juntos)" },
  { campo: "apellido", label: "Apellido" },
  { campo: "nombre", label: "Nombre" },
  { campo: "legajo", label: "Legajo" },
  { campo: "carrera", label: "Carrera" },
  { campo: "email", label: "Mail" },
  { campo: "telefono", label: "Teléfono" },
  { campo: "tipo", label: "Tipo de seminario" },
  { campo: "comision", label: "Comisión" },
  { campo: "autogestion", label: "Autogestión creada" },
];

export type EvaluacionImportable = { id: string; materia: string; nombre: string };

export type MapeoSeminario = {
  campos: Record<CampoSeminario, number | null>;
  // evaluacion_id → columna
  notas: Record<string, number | null>;
};

export type NotaImportada = { valor: number | null; ausente: boolean };

export type FilaSeminario = {
  fila: number; // número de fila en la planilla (base 1)
  dni: string;
  apellido: string;
  nombre: string;
  legajo: string | null;
  carrera: string | null;
  email: string | null;
  telefono: string | null;
  tipo: string | null;
  comision: string | null;
  autogestion: boolean | null;
  notas: Record<string, NotaImportada>;
};

export const MAX_FILAS_SEMINARIO = 3000;

function normalizar(valor: Celda | string): string {
  return (typeof valor === "string" ? valor : (textoCelda(valor) ?? ""))
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const PATRONES: { campo: CampoSeminario; patron: RegExp }[] = [
  { campo: "apellido_nombre", patron: /^(apellido(s)? y nombre(s)?|nombre(s)? y apellido(s)?|nombre completo|alumno|ingresante)$/ },
  { campo: "dni", patron: /^(dni|d n i( n)?|nro doc|n doc|numero de documento|documento|doc)$/ },
  { campo: "apellido", patron: /^apellido(s)?$/ },
  { campo: "nombre", patron: /^nombre(s)?$/ },
  { campo: "legajo", patron: /^(legajo|leg|n leg|nro leg|n de legajo)$/ },
  { campo: "carrera", patron: /^(carrera|especialidad|esp)$/ },
  { campo: "email", patron: /^(e mail|email|mail|correo|correo electronico)$/ },
  { campo: "telefono", patron: /^(telefono|tel|celular|movil)$/ },
  { campo: "tipo", patron: /^(tipo|tipo de seminario|modalidad|seminario)$/ },
  { campo: "comision", patron: /^(comision|com|curso|grupo)$/ },
  { campo: "autogestion", patron: /^(autogestion|autogestion creada|usuario autogestion|cuenta autogestion)$/ },
];

// "Matemática - Parcial 1", "MAT P1", "Fisica 2do parcial", "OU Recup."…
function coincideEvaluacion(encabezado: string, ev: EvaluacionImportable): boolean {
  const h = normalizar(encabezado);
  if (!h) return false;
  const materia = normalizar(ev.materia);
  const sigla = materia
    .split(" ")
    .filter((p) => p.length > 2)
    .map((p) => p[0])
    .join("");
  const nombreMat = materia.split(" ")[0];
  const tieneMateria =
    h.includes(nombreMat) ||
    h.split(" ").some((p) => p.length >= 3 && nombreMat.startsWith(p)) ||
    (sigla.length >= 2 && h.split(" ").includes(sigla));
  if (!tieneMateria) return false;

  const ev_n = normalizar(ev.nombre);
  const numero = ev_n.match(/\d+/)?.[0];
  const esRecup = /recup/.test(ev_n);
  if (esRecup !== /recup|rec\b/.test(h)) return false;
  if (numero) {
    const numeros: string[] = h.match(/\d+/g) ?? [];
    // Sin número en el encabezado ("MAT Recup") se acepta: hay uno solo.
    return numeros.length === 0 || numeros.includes(numero);
  }
  return true;
}

export function detectarColumnasSeminario(
  encabezados: Celda[],
  evaluaciones: EvaluacionImportable[],
): MapeoSeminario {
  const campos = Object.fromEntries(CAMPOS_SEMINARIO.map((c) => [c.campo, null])) as MapeoSeminario["campos"];
  const notas: MapeoSeminario["notas"] = Object.fromEntries(evaluaciones.map((e) => [e.id, null]));
  const usadas = new Set<number>();
  const normalizados = encabezados.map((e) => normalizar(e));
  for (const { campo, patron } of PATRONES) {
    const i = normalizados.findIndex((h, j) => !usadas.has(j) && patron.test(h));
    if (i >= 0) {
      campos[campo] = i;
      usadas.add(i);
    }
  }
  for (const ev of evaluaciones) {
    const i = encabezados.findIndex((h, j) => !usadas.has(j) && coincideEvaluacion(textoCelda(h) ?? "", ev));
    if (i >= 0) {
      notas[ev.id] = i;
      usadas.add(i);
    }
  }
  return { campos, notas };
}

// Una celda de nota: número de 0 a 10 (acepta coma), "A"/"Ausente", o
// vacía. "invalida" si trae otra cosa (se avisa, no se carga).
export function leerNota(celda: Celda): NotaImportada | null | "invalida" {
  const t = textoCelda(celda);
  if (!t || /^[-–—/]+$/.test(t)) return null;
  const n = normalizar(t);
  if (/^(a|aus|ausente|aus\.)$/.test(n)) return { valor: null, ausente: true };
  const num = Number(t.replace(",", "."));
  if (!Number.isFinite(num) || num < 0 || num > 10) return "invalida";
  return { valor: Math.round(num * 100) / 100, ausente: false };
}

function leerSiNo(celda: Celda): boolean | null {
  const n = normalizar(celda);
  if (!n) return null;
  if (/^(si|s|x|ok|creada|creado|true|1)$/.test(n)) return true;
  if (/^(no|n|false|0|pendiente)$/.test(n)) return false;
  // Si la columna trae el usuario de autogestión, cuenta como creada.
  return true;
}

export type LecturaSeminario = {
  filas: FilaSeminario[];
  sinDni: number;
  repetidas: number;
  notasInvalidas: { fila: number; columna: string; valor: string }[];
};

export function armarFilasSeminario(
  filas: Celda[][],
  filaEncabezados: number,
  mapeo: MapeoSeminario,
  evaluaciones: EvaluacionImportable[],
): LecturaSeminario {
  const c = mapeo.campos;
  const celda = (f: Celda[], i: number | null) => (i === null ? null : f[i]);
  const texto = (f: Celda[], i: number | null) => textoCelda(celda(f, i));
  const resultado: LecturaSeminario = { filas: [], sinDni: 0, repetidas: 0, notasInvalidas: [] };
  const vistos = new Set<string>();

  for (let r = filaEncabezados + 1; r < filas.length; r++) {
    const f = filas[r] ?? [];
    if (f.every((x) => textoCelda(x) === null)) continue;
    const dni = normalizarDni(celda(f, c.dni));
    if (!dni) {
      resultado.sinDni++;
      continue;
    }
    if (vistos.has(dni)) {
      resultado.repetidas++;
      continue;
    }
    vistos.add(dni);

    let apellido = texto(f, c.apellido) ?? "";
    let nombre = texto(f, c.nombre) ?? "";
    if (!apellido) {
      const junto = texto(f, c.apellido_nombre);
      if (junto) ({ apellido, nombre } = separarApellidoNombre(junto));
      else if (nombre) [apellido, nombre] = [nombre, ""];
    }
    if (!apellido) apellido = "(sin apellido)";

    const notas: Record<string, NotaImportada> = {};
    for (const ev of evaluaciones) {
      const col = mapeo.notas[ev.id];
      if (col === null || col === undefined) continue;
      const n = leerNota(f[col]);
      if (n === "invalida") {
        resultado.notasInvalidas.push({
          fila: r + 1,
          columna: `${ev.materia} · ${ev.nombre}`,
          valor: textoCelda(f[col]) ?? "",
        });
      } else if (n) {
        notas[ev.id] = n;
      }
    }

    const email = texto(f, c.email);
    resultado.filas.push({
      fila: r + 1,
      dni,
      apellido: apellido.slice(0, 120),
      nombre: nombre.slice(0, 120),
      legajo: texto(f, c.legajo)?.slice(0, 30) ?? null,
      carrera: texto(f, c.carrera)?.slice(0, 120) ?? null,
      email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email.toLowerCase().slice(0, 200) : null,
      telefono: texto(f, c.telefono)?.slice(0, 40) ?? null,
      tipo: texto(f, c.tipo)?.slice(0, 80) ?? null,
      comision: texto(f, c.comision)?.slice(0, 80) ?? null,
      autogestion: c.autogestion === null ? null : leerSiNo(celda(f, c.autogestion)),
      notas,
    });
  }
  return resultado;
}

// Del navegador llega cualquier cosa: se rearma cada fila con tipos y
// límites antes de tocar la base.
export function sanearFilasSeminario(entrada: unknown, evaluacionIds: Set<string>): FilaSeminario[] | null {
  if (!Array.isArray(entrada) || entrada.length > MAX_FILAS_SEMINARIO) return null;
  const txt = (v: unknown, max: number) =>
    typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null;
  const vistos = new Set<string>();
  const filas: FilaSeminario[] = [];
  for (const x of entrada as Record<string, unknown>[]) {
    if (!x || typeof x !== "object") continue;
    const dni = typeof x.dni === "string" && /^[0-9]{6,9}$/.test(x.dni) ? x.dni : null;
    if (!dni || vistos.has(dni)) continue;
    vistos.add(dni);
    const notas: Record<string, NotaImportada> = {};
    if (x.notas && typeof x.notas === "object") {
      for (const [id, n] of Object.entries(x.notas as Record<string, NotaImportada>)) {
        if (!evaluacionIds.has(id) || !n || typeof n !== "object") continue;
        const ausente = n.ausente === true;
        const valor = typeof n.valor === "number" && n.valor >= 0 && n.valor <= 10 ? Math.round(n.valor * 100) / 100 : null;
        if (ausente || valor !== null) notas[id] = { valor: ausente ? null : valor, ausente };
      }
    }
    const email = txt(x.email, 200);
    filas.push({
      fila: Number.isInteger(x.fila) ? (x.fila as number) : 0,
      dni,
      apellido: txt(x.apellido, 120) ?? "(sin apellido)",
      nombre: txt(x.nombre, 120) ?? "",
      legajo: txt(x.legajo, 30),
      carrera: txt(x.carrera, 120),
      email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email.toLowerCase() : null,
      telefono: txt(x.telefono, 40),
      tipo: txt(x.tipo, 80),
      comision: txt(x.comision, 80),
      autogestion: typeof x.autogestion === "boolean" ? x.autogestion : null,
      notas,
    });
  }
  return filas;
}
