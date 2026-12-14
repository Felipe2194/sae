// Cálculo de correlatividades con código, a partir del JSON del plan
// (datos/correlatividades_isi_plan2023.json). Sirve para la decisión abierta 3 de la
// propuesta: si en las pruebas el modelo se equivoca con correlativas, el chat puede
// calcular la respuesta acá y pedirle al modelo solo que la explique.

export interface MateriaPlan {
  nivel: number;
  numero: number;
  nombre: string;
  regimen: string | null;
  para_cursar: { regularizadas: number[]; aprobadas: number[] };
  para_rendir: { aprobadas: number[] | "TODAS" };
}

export interface PlanCorrelativas {
  carrera: string;
  plan: string;
  materias: MateriaPlan[];
}

export type Accion = "cursar" | "rendir";
export type Condicion = "regularizada" | "aprobada";

export interface Requisito {
  numero: number;
  nombre: string;
  condicion: Condicion;
  cumple: boolean;
}

export interface ResultadoCorrelativas {
  materia: { numero: number; nombre: string; nivel: number };
  accion: Accion;
  puede: boolean;
  requisitos: Requisito[];
  faltan: Requisito[];
}

/**
 * Evalúa si se puede cursar o rendir una materia.
 * `aprobadas` y `regularizadas` son números de materia del plan. Una aprobada cuenta
 * también como regularizada.
 */
export function evaluarCorrelativas(
  plan: PlanCorrelativas,
  numeroMateria: number,
  accion: Accion,
  estado: { regularizadas: number[]; aprobadas: number[] },
): ResultadoCorrelativas {
  const porNumero = new Map(plan.materias.map((m) => [m.numero, m]));
  const materia = porNumero.get(numeroMateria);
  if (!materia) throw new Error(`La materia ${numeroMateria} no está en el plan ${plan.plan}`);

  const aprobadas = new Set(estado.aprobadas);
  const regularizadas = new Set([...estado.regularizadas, ...estado.aprobadas]);
  const nombre = (n: number) => porNumero.get(n)?.nombre ?? `Materia ${n}`;

  const requisitos: Requisito[] = [];
  if (accion === "cursar") {
    for (const n of materia.para_cursar.regularizadas)
      requisitos.push({ numero: n, nombre: nombre(n), condicion: "regularizada", cumple: regularizadas.has(n) });
    for (const n of materia.para_cursar.aprobadas)
      requisitos.push({ numero: n, nombre: nombre(n), condicion: "aprobada", cumple: aprobadas.has(n) });
  } else {
    const lista =
      materia.para_rendir.aprobadas === "TODAS"
        ? plan.materias.map((m) => m.numero).filter((n) => n !== numeroMateria && !esFinalDeCarrera(porNumero.get(n)!))
        : materia.para_rendir.aprobadas;
    for (const n of lista)
      requisitos.push({ numero: n, nombre: nombre(n), condicion: "aprobada", cumple: aprobadas.has(n) });
  }

  const faltan = requisitos.filter((r) => !r.cumple);
  return {
    materia: { numero: materia.numero, nombre: materia.nombre, nivel: materia.nivel },
    accion,
    puede: faltan.length === 0,
    requisitos,
    faltan,
  };
}

// Proyecto Final y PPS piden "TODAS" para rendir. Supuesto a confirmar con
// Secretaría Académica: no se exigen entre sí (si no, ninguna de las dos se podría
// rendir primero). Las electivas no están en el JSON y no se cuentan.
function esFinalDeCarrera(m: MateriaPlan): boolean {
  return m.para_rendir.aprobadas === "TODAS";
}

/** Busca una materia por nombre aproximado ("am2", "bases de datos", "simu"). */
export function buscarMateria(plan: PlanCorrelativas, texto: string): MateriaPlan[] {
  const norm = (s: string) =>
    s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
  const q = norm(texto);
  return plan.materias.filter((m) => norm(m.nombre).includes(q));
}
