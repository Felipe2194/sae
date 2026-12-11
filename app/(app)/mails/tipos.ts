// Tipos de la pantalla de Mails, compartidos entre la página (server), las
// acciones y los componentes cliente.

import type { ModuloMail } from "@/lib/mails/variables";

export type EstadoEnvio = "pendiente" | "enviando" | "enviado" | "simulado" | "fallido" | "cancelado";

export type Plantilla = {
  id: string;
  modulo: ModuloMail;
  clave: string | null;
  nombre: string;
  asunto: string;
  cuerpo: string;
  version: number;
  activa: boolean;
  actualizada_en: string;
  actualizada_por: string | null;
};

export type Tanda = {
  id: string;
  descripcion: string;
  modulo: ModuloMail;
  plantilla: string | null;
  creada_por: string | null;
  creada_en: string;
  total: number;
  enviados: number;
  pendientes: number;
  fallidos: number;
  cancelados: number;
};

export type EnvioFila = {
  id: string;
  destinatario: string;
  alumno: string | null;
  asunto: string;
  estado: EstadoEnvio;
  motivo: "tanda" | "automatico" | "prueba" | "individual";
  modulo: ModuloMail;
  plantilla: string | null;
  tanda_id: string | null;
  creado_en: string;
  enviado_en: string | null;
};

export type EnvioDetalle = {
  id: string;
  destinatario: string;
  asunto: string;
  cuerpo_html: string;
  estado: EstadoEnvio;
  motivo: string;
  intentos: number;
  ultimo_error: string | null;
  proveedor: string | null;
  mensaje_id: string | null;
  creado_en: string;
  enviado_en: string | null;
  plantilla: string | null;
  plantilla_version: number | null;
  disparado_por: string | null;
};

export type Disparador = { evento: string; plantilla_id: string; activo: boolean };

export type FiltroDestinatarios = {
  texto?: string;
  carrera?: string;
  programaId?: string;
  anio?: number;
  soloActivas?: boolean;
  // DNIs o mails pegados.
  lista?: string;
  // Inscriptos a una edición del seminario, opcionalmente de una comisión y
  // según cómo les fue.
  seminarioEdicionId?: string;
  seminarioComisionId?: string;
  seminarioResultado?: "aprobados" | "con_pendientes";
};

export const ESTADO_ENVIO: Record<EstadoEnvio, { label: string; clase: string }> = {
  pendiente: { label: "En cola", clase: "bg-slate-100 text-slate-700 border-slate-200" },
  enviando: { label: "Enviando", clase: "bg-sky-100 text-sky-800 border-sky-200" },
  enviado: { label: "Enviado", clase: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  simulado: { label: "Simulado", clase: "bg-violet-100 text-violet-800 border-violet-200" },
  fallido: { label: "Falló", clase: "bg-red-100 text-red-800 border-red-200" },
  cancelado: { label: "Cancelado", clase: "bg-zinc-100 text-zinc-600 border-zinc-200" },
};

// Fecha corta "11/12 13:26" siempre en hora argentina. No se usa
// toLocaleString a secas: el servidor (UTC en Vercel, otro ICU) y el
// navegador formatean distinto y React marca error de hidratación.
const FORMATO_FECHA = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function fechaCorta(s: string | null, conAnio = false): string {
  if (!s) return "—";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "—";
  const p = Object.fromEntries(FORMATO_FECHA.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}${conAnio ? `/${p.year}` : ""} ${p.hour}:${p.minute}`;
}

export function diaCorto(s: string): string {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "—";
  const p = Object.fromEntries(FORMATO_FECHA.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year}`;
}
