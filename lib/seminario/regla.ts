// Regla de aprobación del Seminario: de las notas de una materia sale su
// condición. Lógica pura, compartida por la grilla (navegador), la ficha,
// los filtros y el mail de resultados (servidor). La condición no se guarda:
// se calcula siempre desde las notas y la regla de la edición.

export type Regla = {
  // Nota mínima para aprobar (0 a 10).
  nota_minima: number;
  // "todos": cada parcial (con su recuperatorio) tiene que llegar a la
  // mínima. "promedio": alcanza con que el promedio de los parciales llegue.
  combinacion: "todos" | "promedio";
  // Qué hace la nota del recuperatorio con la del parcial que recupera:
  // "reemplaza" (vale la del recuperatorio aunque sea menor) o "mejor" (vale
  // la más alta de las dos).
  recuperatorio: "reemplaza" | "mejor";
};

export const REGLA_POR_DEFECTO: Regla = { nota_minima: 6, combinacion: "todos", recuperatorio: "reemplaza" };

export function leerRegla(valor: unknown): Regla {
  const v = (valor && typeof valor === "object" ? valor : {}) as Partial<Regla>;
  const minima = Number(v.nota_minima);
  return {
    nota_minima: Number.isFinite(minima) && minima >= 0 && minima <= 10 ? minima : REGLA_POR_DEFECTO.nota_minima,
    combinacion: v.combinacion === "promedio" ? "promedio" : "todos",
    recuperatorio: v.recuperatorio === "mejor" ? "mejor" : "reemplaza",
  };
}

export type Condicion = "aprobado" | "desaprobado" | "pendiente" | "sin_evaluaciones";

export const LABEL_CONDICION: Record<Condicion, string> = {
  aprobado: "Aprobado",
  desaprobado: "Desaprobado",
  pendiente: "En curso",
  sin_evaluaciones: "Sin evaluaciones",
};

export type EvaluacionRegla = {
  id: string;
  tipo: "parcial" | "recuperatorio";
  recupera_id: string | null;
};

export type NotaRegla = { valor: number | null; ausente: boolean };

export type ResultadoMateria = {
  condicion: Condicion;
  // Nota final de la materia (promedio de las notas efectivas de los
  // parciales), si están todas.
  nota: number | null;
};

// Nota que cuenta para un parcial, teniendo en cuenta su recuperatorio.
// undefined = todavía no hay nada cargado (ni nota ni ausente).
function notaEfectiva(
  parcial: EvaluacionRegla,
  recuperatorios: EvaluacionRegla[],
  notas: Map<string, NotaRegla>,
  regla: Regla,
): number | undefined {
  const valorDe = (n: NotaRegla | undefined): number | undefined =>
    n === undefined ? undefined : n.ausente ? 0 : (n.valor ?? undefined);
  const propia = valorDe(notas.get(parcial.id));
  const recups = recuperatorios
    .map((r) => valorDe(notas.get(r.id)))
    .filter((v): v is number => v !== undefined);

  if (recups.length === 0) return propia;
  const ultimoRecup = recups[recups.length - 1];
  if (regla.recuperatorio === "reemplaza") return ultimoRecup;
  return Math.max(propia ?? 0, ...recups);
}

export function condicionMateria(
  evaluaciones: EvaluacionRegla[],
  notas: Map<string, NotaRegla>,
  regla: Regla,
): ResultadoMateria {
  const parciales = evaluaciones.filter((e) => e.tipo === "parcial");
  if (parciales.length === 0) return { condicion: "sin_evaluaciones", nota: null };

  const efectivas = parciales.map((p) =>
    notaEfectiva(
      p,
      evaluaciones.filter((e) => e.tipo === "recuperatorio" && e.recupera_id === p.id),
      notas,
      regla,
    ),
  );

  const cargadas = efectivas.filter((v): v is number => v !== undefined);
  const completo = cargadas.length === efectivas.length;
  const promedio = completo ? Math.round((cargadas.reduce((a, b) => a + b, 0) / cargadas.length) * 100) / 100 : null;

  if (regla.combinacion === "todos") {
    // Se decide recién con todos los parciales cargados: hasta entonces,
    // "en curso" (aunque uno ya esté desaprobado, puede recuperarse).
    if (!completo) return { condicion: "pendiente", nota: null };
    return {
      condicion: cargadas.every((v) => v >= regla.nota_minima) ? "aprobado" : "desaprobado",
      nota: promedio,
    };
  }
  if (!completo) return { condicion: "pendiente", nota: null };
  return { condicion: promedio! >= regla.nota_minima ? "aprobado" : "desaprobado", nota: promedio };
}
