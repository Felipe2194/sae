// Qué variables se pueden usar en una plantilla según de dónde sale el
// mail, y cómo se arman los datos de un alumno. Compartido entre el editor
// (ayuda + vista previa) y el servidor (envío). Sin "use client" a
// propósito: lo llaman Server Components.

import type { Contexto } from "./plantilla";

export type ModuloMail = "general" | "seminario" | "becas";

export const MODULOS_MAIL: { value: ModuloMail; label: string }[] = [
  { value: "general", label: "General" },
  { value: "seminario", label: "Seminario de Ingreso" },
  { value: "becas", label: "Becas" },
];

export type VariableDoc = { nombre: string; descripcion: string; ejemplo: string };

const ALUMNO: VariableDoc[] = [
  { nombre: "nombre", descripcion: "Nombre", ejemplo: "{{nombre}}" },
  { nombre: "apellido", descripcion: "Apellido", ejemplo: "{{apellido}}" },
  { nombre: "nombre_completo", descripcion: "Nombre y apellido", ejemplo: "{{nombre_completo}}" },
  { nombre: "dni", descripcion: "DNI", ejemplo: "{{dni}}" },
  { nombre: "legajo", descripcion: "Legajo (puede estar vacío)", ejemplo: "{{#si legajo}}Legajo {{legajo}}{{/si}}" },
  { nombre: "carrera", descripcion: "Carrera", ejemplo: "{{carrera}}" },
  { nombre: "email", descripcion: "Mail del alumno", ejemplo: "{{email}}" },
  { nombre: "fecha_hoy", descripcion: "Fecha del envío", ejemplo: "{{fecha_hoy}}" },
];

// Las de Seminario y Becas las completan esos módulos al disparar el mail
// (ver contextoSeminario / contextoBecas cuando estén).
const SEMINARIO: VariableDoc[] = [
  { nombre: "tipo_seminario", descripcion: "Tipo de seminario", ejemplo: "{{tipo_seminario}}" },
  { nombre: "comision", descripcion: "Comisión", ejemplo: "{{comision}}" },
  {
    nombre: "autogestion_usuario",
    descripcion: "Usuario de autogestión",
    ejemplo: "{{autogestion_usuario}}",
  },
  {
    nombre: "materias",
    descripcion: "Lista de materias con materia, condicion y nota",
    ejemplo: "{{#cada materias}}\n- {{materia}}: {{condicion}}\n{{/cada}}",
  },
  {
    nombre: "todas_aprobadas",
    descripcion: "Sí si aprobó las tres materias",
    ejemplo: "{{#si todas_aprobadas}}¡Felicitaciones!{{sino}}Tenés materias pendientes.{{/si}}",
  },
];

const BECAS: VariableDoc[] = [
  { nombre: "beca", descripcion: "Beca que tiene", ejemplo: "{{beca}}" },
  { nombre: "anio", descripcion: "Año de la beca", ejemplo: "{{anio}}" },
  { nombre: "estado_beca", descripcion: "Estado de la beca", ejemplo: "{{estado_beca}}" },
  {
    nombre: "ultima_certificacion",
    descripcion: "Última certificación registrada",
    ejemplo: "{{ultima_certificacion}}",
  },
];

export function variablesDe(modulo: ModuloMail): { grupo: string; variables: VariableDoc[] }[] {
  const grupos = [{ grupo: "Alumno", variables: ALUMNO }];
  if (modulo === "seminario") grupos.push({ grupo: "Seminario", variables: SEMINARIO });
  if (modulo === "becas") grupos.push({ grupo: "Becas", variables: BECAS });
  return grupos;
}

export type AlumnoMail = {
  id: string;
  dni: string;
  apellido: string;
  nombre: string;
  legajo: string | null;
  carrera: string | null;
  email: string | null;
};

export function contextoAlumno(a: AlumnoMail, hoy = new Date()): Contexto {
  return {
    nombre: a.nombre,
    apellido: a.apellido,
    nombre_completo: [a.nombre, a.apellido].filter(Boolean).join(" "),
    dni: a.dni,
    legajo: a.legajo ?? "",
    carrera: a.carrera ?? "",
    email: a.email ?? "",
    fecha_hoy: hoy.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" }),
  };
}

// Datos de ejemplo para la vista previa cuando todavía no hay alumnos.
export const ALUMNO_EJEMPLO: AlumnoMail = {
  id: "ejemplo",
  dni: "40123456",
  apellido: "Pérez",
  nombre: "Lucía",
  legajo: "12345",
  carrera: "Ingeniería en Sistemas de Información",
  email: "lucia.perez@ejemplo.com",
};

export const CONTEXTO_EJEMPLO_MODULO: Record<ModuloMail, Contexto> = {
  general: {},
  seminario: {
    tipo_seminario: "Presencial",
    comision: "Comisión 1",
    autogestion_usuario: "40123456",
    materias: [
      { materia: "Matemática", condicion: "Aprobado", nota: "7" },
      { materia: "Física", condicion: "Desaprobado", nota: "4" },
      { materia: "Orientación Universitaria", condicion: "Aprobado", nota: "8" },
    ],
    todas_aprobadas: false,
  },
  becas: {
    beca: "Investigación y Servicio",
    anio: 2026,
    estado_beca: "Activa",
    ultima_certificacion: "marzo 2026",
  },
};

export function validarEmail(email: string | null | undefined): string | null {
  const e = (email ?? "").trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : null;
}
