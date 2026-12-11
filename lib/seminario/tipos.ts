// Tipos y cálculos puros del Seminario de Ingreso, compartidos entre la
// página (server), las acciones y los componentes cliente. Sin "use client"
// a propósito: lo llaman Server Components.

import type { Contexto } from "@/lib/mails/plantilla";
import {
  condicionMateria,
  LABEL_CONDICION,
  type Condicion,
  type NotaRegla,
  type Regla,
  type ResultadoMateria,
} from "./regla";

export type Edicion = { id: string; nombre: string; anio: number; regla: Regla; activa: boolean };
export type Materia = { id: string; nombre: string; orden: number; activa: boolean };
export type TipoSeminario = { id: string; nombre: string; activo: boolean };
export type Comision = { id: string; nombre: string };
export type Docente = { comision_id: string; materia_id: string; usuario_id: string; nombre: string };
export type Evaluacion = {
  id: string;
  materia_id: string;
  nombre: string;
  tipo: "parcial" | "recuperatorio";
  recupera_id: string | null;
  orden: number;
};

export type EstadoInscripcion = "preinscripto" | "inscripto" | "baja";
export const ESTADOS_INSCRIPCION: { value: EstadoInscripcion; label: string }[] = [
  { value: "preinscripto", label: "Preinscripto" },
  { value: "inscripto", label: "Inscripto" },
  { value: "baja", label: "Baja" },
];

export type Inscripcion = {
  id: string;
  estudiante_id: string;
  dni: string;
  apellido: string;
  nombre: string;
  legajo: string | null;
  carrera: string | null;
  email: string | null;
  telefono: string | null;
  tipo_id: string | null;
  comision_id: string | null;
  estado: EstadoInscripcion;
  cursando: boolean;
  autogestion_creada: boolean;
  autogestion_fecha: string | null;
  autogestion_usuario: string | null;
  observaciones: string | null;
  anulada_en: string | null;
};

export type Nota = { inscripcion_id: string; evaluacion_id: string; valor: number | null; ausente: boolean };

export type HistorialNota = {
  evaluacion: string;
  materia: string;
  valor_anterior: number | null;
  ausente_anterior: boolean | null;
  valor_nuevo: number | null;
  ausente_nuevo: boolean;
  usuario: string | null;
  cambiado_en: string;
};

export const MATERIAS_SUGERIDAS = ["Matemática", "Física", "Orientación Universitaria"];
export const TIPOS_SUGERIDOS = ["Presencial", "A distancia"];
export const EVALUACIONES_SUGERIDAS = ["Parcial 1", "Parcial 2"];

// Notas agrupadas por inscripción → evaluación.
export function indexarNotas(notas: Nota[]): Map<string, Map<string, NotaRegla>> {
  const por = new Map<string, Map<string, NotaRegla>>();
  for (const n of notas) {
    let m = por.get(n.inscripcion_id);
    if (!m) por.set(n.inscripcion_id, (m = new Map()));
    m.set(n.evaluacion_id, { valor: n.valor === null ? null : Number(n.valor), ausente: n.ausente });
  }
  return por;
}

export function condicionesDe(
  notasDeInscripcion: Map<string, NotaRegla> | undefined,
  materias: Materia[],
  evaluaciones: Evaluacion[],
  regla: Regla,
): Record<string, ResultadoMateria> {
  const notas = notasDeInscripcion ?? new Map<string, NotaRegla>();
  return Object.fromEntries(
    materias.map((m) => [
      m.id,
      condicionMateria(
        evaluaciones.filter((e) => e.materia_id === m.id),
        notas,
        regla,
      ),
    ]),
  );
}

export function todasAprobadas(condiciones: Record<string, ResultadoMateria>): boolean {
  const lista = Object.values(condiciones).filter((c) => c.condicion !== "sin_evaluaciones");
  return lista.length > 0 && lista.every((c) => c.condicion === "aprobado");
}

const formatoNota = (n: number | null) =>
  n === null ? "" : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, "").replace(".", ",");

export { formatoNota };

// Variables del mail para un ingresante (ver lib/mails/variables.ts).
export function contextoSeminario(
  insc: Inscripcion,
  datos: {
    materias: Materia[];
    evaluaciones: Evaluacion[];
    regla: Regla;
    tipos: TipoSeminario[];
    comisiones: Comision[];
    notas: Map<string, NotaRegla> | undefined;
  },
): Contexto {
  const condiciones = condicionesDe(datos.notas, datos.materias, datos.evaluaciones, datos.regla);
  return {
    tipo_seminario: datos.tipos.find((t) => t.id === insc.tipo_id)?.nombre ?? "",
    comision: datos.comisiones.find((c) => c.id === insc.comision_id)?.nombre ?? "",
    autogestion_usuario: insc.autogestion_usuario ?? "",
    materias: datos.materias.map((m) => ({
      materia: m.nombre,
      condicion: LABEL_CONDICION[condiciones[m.id]?.condicion ?? "pendiente"],
      nota: formatoNota(condiciones[m.id]?.nota ?? null),
    })),
    todas_aprobadas: todasAprobadas(condiciones),
  };
}

export type { Condicion };

export const CLASE_CONDICION: Record<Condicion, string> = {
  aprobado: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-900",
  desaprobado: "bg-red-100 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-200 dark:border-red-900",
  pendiente: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800",
  sin_evaluaciones: "bg-zinc-50 text-zinc-500 border-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:border-zinc-800",
};

export { LABEL_CONDICION };

// "7", "7,5", "A" (ausente) o vacío, como se escribe en la grilla.
export function textoNota(n: { valor: number | null; ausente: boolean } | undefined): string {
  if (!n) return "";
  if (n.ausente) return "A";
  return formatoNota(n.valor);
}

// Lo que se tipea en una celda: vacío, "A"/"aus" o un número de 0 a 10.
export function interpretarCelda(texto: string): { valor: number | null; ausente: boolean } | null | "invalida" {
  const t = texto.trim().toLowerCase();
  if (!t) return null;
  if (/^(a|aus|ausente)$/.test(t)) return { valor: null, ausente: true };
  const n = Number(t.replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 10) return "invalida";
  return { valor: Math.round(n * 100) / 100, ausente: false };
}
