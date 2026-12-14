// Tipos TypeScript del modelo de datos. Mantenidos a mano (sin generador Supabase).
// Cada tabla tiene tres variantes: Row (lectura), Insert (creación), Update (modificación parcial).

import type { CamposFormularioViaje } from "@/lib/viajes/campos-formulario";

// === Enums ===================================================================

export type RolUsuario = "miembro" | "administrador";
export type EstadoUsuario = "pendiente" | "activo" | "inactivo";
export type EstadoTarea = "por_hacer" | "en_progreso" | "hecha";
export type PrioridadTarea = "baja" | "media" | "alta";
export type TipoAdjunto = "archivo" | "enlace";
export type TipoVisita =
  | "visita_colegio"
  | "nos_visitan"
  | "feria_expo"
  | "charla_taller"
  | "virtual"
  | "otro";
export type EstadoVisita =
  | "pendiente"
  | "confirmado"
  | "realizado"
  | "cancelado"
  | "reprogramado";
export type EstadoRelacionColegio = "nuevo" | "activo" | "inactivo";
export type EstadoViaje =
  | "borrador"
  | "inscripciones_abiertas"
  | "inscripciones_cerradas"
  | "realizado"
  | "cancelado";
export type EstadoIntegranteViaje =
  | "pendiente"
  | "confirmado"
  | "lista_espera"
  | "rechazado"
  | "cancelado";

// === organizacion ============================================================

export interface OrganizacionRow {
  id: string;
  nombre: string;
  slug: string;
  logo_url: string | null;
  zona_horaria: string;
  color_principal: string | null;
  creada_en: string;
  calendario_habilitado: boolean;
  cronograma_habilitado: boolean;
  proyectos_habilitado: boolean;
  visitas_habilitado: boolean;
  tablero_habilitado: boolean;
  google_calendar_id: string | null;
  viajes_habilitado: boolean;
  becas_habilitado: boolean;
  frevi_habilitado: boolean;
}

export interface OrganizacionInsert {
  id?: string;
  nombre: string;
  slug: string;
  logo_url?: string | null;
  zona_horaria?: string;
  color_principal?: string | null;
  calendario_habilitado?: boolean;
  cronograma_habilitado?: boolean;
  proyectos_habilitado?: boolean;
  visitas_habilitado?: boolean;
  tablero_habilitado?: boolean;
  google_calendar_id?: string | null;
  viajes_habilitado?: boolean;
  becas_habilitado?: boolean;
  frevi_habilitado?: boolean;
}

export type OrganizacionUpdate = Partial<OrganizacionInsert>;

// === usuario =================================================================

export interface UsuarioRow {
  id: string;
  organizacion_id: string;
  nombre: string;
  email: string;
  password_hash: string;
  avatar_url: string | null;
  rol: RolUsuario;
  estado: EstadoUsuario;
  creada_en: string;
  playlist_url: string | null;
  avatar_color: string | null;
  ultimo_login: string | null;
  es_cuenta_generica: boolean;
  fondo_tipo: "gradiente" | "imagen" | null;
  fondo_valor: string | null;
  es_superadmin: boolean;
  color_principal: string | null;
  musica_mobile_habilitada: boolean;
}

export interface UsuarioInsert {
  id?: string;
  organizacion_id: string;
  nombre: string;
  email: string;
  password_hash: string;
  avatar_url?: string | null;
  rol?: RolUsuario;
  estado?: EstadoUsuario;
  playlist_url?: string | null;
  avatar_color?: string | null;
  es_cuenta_generica?: boolean;
  fondo_tipo?: "gradiente" | "imagen" | null;
  fondo_valor?: string | null;
  es_superadmin?: boolean;
  color_principal?: string | null;
  musica_mobile_habilitada?: boolean;
}

export type UsuarioUpdate = Partial<Omit<UsuarioInsert, "organizacion_id">>;

// === area ====================================================================

export interface AreaRow {
  id: string;
  organizacion_id: string;
  nombre: string;
  color: string;
  descripcion: string | null;
  responsable_id: string | null;
  activa: boolean;
  creada_en: string;
  archivada_en: string | null;
}

export interface AreaInsert {
  id?: string;
  organizacion_id: string;
  nombre: string;
  color: string;
  descripcion?: string | null;
  responsable_id?: string | null;
  activa?: boolean;
}

export type AreaUpdate = Partial<Omit<AreaInsert, "organizacion_id">>;

// === tarea ===================================================================

export interface TareaRow {
  id: string;
  organizacion_id: string;
  area_id: string;
  titulo: string;
  descripcion: string | null;
  responsable_id: string | null;
  estado: EstadoTarea;
  prioridad: PrioridadTarea;
  fecha_vencimiento: string | null;
  recurrencia: unknown | null;
  google_event_id: string | null;
  creada_por: string;
  creada_en: string;
  completada_en: string | null;
  orden: number;
  archivada: boolean;
  archivada_en: string | null;
  duracion_estimada_hs: number | null;
  duracion_real_hs: number | null;
  viaje_id: string | null;
}

export interface TareaInsert {
  id?: string;
  organizacion_id: string;
  area_id: string;
  titulo: string;
  descripcion?: string | null;
  responsable_id?: string | null;
  estado?: EstadoTarea;
  prioridad?: PrioridadTarea;
  fecha_vencimiento?: string | null;
  recurrencia?: unknown | null;
  google_event_id?: string | null;
  creada_por: string;
  completada_en?: string | null;
  orden?: number;
  archivada?: boolean;
  duracion_estimada_hs?: number | null;
  duracion_real_hs?: number | null;
  viaje_id?: string | null;
}

export type TareaUpdate = Partial<
  Omit<TareaInsert, "organizacion_id" | "creada_por">
>;

// === comentario ==============================================================

export interface ComentarioRow {
  id: string;
  tarea_id: string;
  autor_id: string;
  contenido: string;
  creado_en: string;
}

export interface ComentarioInsert {
  id?: string;
  tarea_id: string;
  autor_id: string;
  contenido: string;
}

export type ComentarioUpdate = Pick<ComentarioInsert, "contenido">;

// === adjunto =================================================================

export interface AdjuntoRow {
  id: string;
  tarea_id: string;
  nombre: string;
  tipo: TipoAdjunto;
  url: string;
  subido_por: string;
  creado_en: string;
}

export interface AdjuntoInsert {
  id?: string;
  tarea_id: string;
  nombre: string;
  tipo: TipoAdjunto;
  url: string;
  subido_por: string;
}

export type AdjuntoUpdate = Pick<AdjuntoInsert, "nombre" | "url">;

// === acceso_rapido ===========================================================

export interface AccesoRapidoRow {
  id: string;
  organizacion_id: string;
  area_id: string | null;
  viaje_id: string | null;
  etiqueta: string;
  url: string;
  icono: string | null;
  orden: number;
}

export interface AccesoRapidoInsert {
  id?: string;
  organizacion_id: string;
  area_id?: string | null;
  viaje_id?: string | null;
  etiqueta: string;
  url: string;
  icono?: string | null;
  orden?: number;
}

export type AccesoRapidoUpdate = Partial<
  Omit<AccesoRapidoInsert, "organizacion_id">
>;

// === turno ===================================================================

export interface TurnoRow {
  id: string;
  organizacion_id: string;
  usuario_id: string;
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
  vigente_desde: string;
  vigente_hasta: string | null;
}

export interface TurnoInsert {
  id?: string;
  organizacion_id: string;
  usuario_id: string;
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
  vigente_desde?: string;
  vigente_hasta?: string | null;
}

export type TurnoUpdate = Partial<
  Pick<
    TurnoInsert,
    "hora_inicio" | "hora_fin" | "vigente_desde" | "vigente_hasta"
  >
>;

// === bitacora_diaria =========================================================

export interface BitacoraDiariaRow {
  id: string;
  organizacion_id: string;
  usuario_id: string;
  fecha: string;
  hecho: string | null;
  pendiente: string | null;
  observaciones: string | null;
  creada_en: string;
}

export interface BitacoraDiariaInsert {
  id?: string;
  organizacion_id: string;
  usuario_id: string;
  fecha?: string;
  hecho?: string | null;
  pendiente?: string | null;
  observaciones?: string | null;
}

export type BitacoraDiariaUpdate = Partial<
  Pick<BitacoraDiariaInsert, "hecho" | "pendiente" | "observaciones">
>;

// === colegio ==================================================================

export interface ColegioRow {
  id: string;
  organizacion_id: string;
  nombre: string;
  ciudad: string | null;
  zona: string | null;
  provincia: string | null;
  contacto_nombre: string | null;
  contacto_cargo: string | null;
  contacto_email: string | null;
  contacto_telefono: string | null;
  estado_relacion: EstadoRelacionColegio;
  creado_en: string;
}

export interface ColegioInsert {
  id?: string;
  organizacion_id: string;
  nombre: string;
  ciudad?: string | null;
  zona?: string | null;
  provincia?: string | null;
  contacto_nombre?: string | null;
  contacto_cargo?: string | null;
  contacto_email?: string | null;
  contacto_telefono?: string | null;
  estado_relacion?: EstadoRelacionColegio;
}

export type ColegioUpdate = Partial<Omit<ColegioInsert, "organizacion_id">>;

// === visita_colegio ===========================================================

export interface VisitaColegioRow {
  id: string;
  organizacion_id: string;
  colegio_id: string;
  fecha: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  tipo: TipoVisita;
  estado: EstadoVisita;
  cant_alumnos: number | null;
  contacto_nombre: string | null;
  contacto_cargo: string | null;
  contacto_email: string | null;
  contacto_telefono: string | null;
  observaciones: string | null;
  asignado_por_id: string | null;
  google_event_id: string | null;
  creada_por: string;
  creada_en: string;
}

export interface VisitaColegioInsert {
  id?: string;
  organizacion_id: string;
  colegio_id: string;
  fecha: string;
  hora_inicio?: string | null;
  hora_fin?: string | null;
  tipo: TipoVisita;
  estado?: EstadoVisita;
  cant_alumnos?: number | null;
  contacto_nombre?: string | null;
  contacto_cargo?: string | null;
  contacto_email?: string | null;
  contacto_telefono?: string | null;
  observaciones?: string | null;
  asignado_por_id?: string | null;
  google_event_id?: string | null;
  creada_por: string;
}

export type VisitaColegioUpdate = Partial<
  Omit<VisitaColegioInsert, "organizacion_id" | "creada_por">
>;

// === visita_integrante ========================================================

export interface VisitaIntegranteRow {
  visita_id: string;
  usuario_id: string;
}

// === viaje ====================================================================

export interface ViajeRow {
  id: string;
  organizacion_id: string;
  nombre: string;
  destino: string;
  fecha_inicio: string;
  fecha_fin: string | null;
  cupo_maximo: number | null;
  precio: number | null;
  estado: EstadoViaje;
  codigo_publico: string;
  descripcion_publica: string | null;
  info_participantes: string | null;
  campos_formulario: CamposFormularioViaje;
  creada_por: string;
  creada_en: string;
}

export interface ViajeInsert {
  id?: string;
  organizacion_id: string;
  nombre: string;
  destino: string;
  fecha_inicio: string;
  fecha_fin?: string | null;
  cupo_maximo?: number | null;
  precio?: number | null;
  estado?: EstadoViaje;
  codigo_publico: string;
  descripcion_publica?: string | null;
  info_participantes?: string | null;
  campos_formulario?: CamposFormularioViaje;
  creada_por: string;
}

export type ViajeUpdate = Partial<
  Omit<ViajeInsert, "organizacion_id" | "creada_por" | "codigo_publico">
>;

// === viaje_integrante =========================================================

export interface ViajeIntegranteRow {
  id: string;
  viaje_id: string;
  nombre: string;
  apellido: string;
  dni: string;
  legajo: string | null;
  carrera: string | null;
  anio_cursada: string | null;
  email: string | null;
  telefono: string | null;
  estado: EstadoIntegranteViaje;
  monto_a_pagar: number | null;
  notas_internas: string | null;
  creado_en: string;
}

export interface ViajeIntegranteInsert {
  id?: string;
  viaje_id: string;
  nombre: string;
  apellido: string;
  dni: string;
  legajo?: string | null;
  carrera?: string | null;
  anio_cursada?: string | null;
  email?: string | null;
  telefono?: string | null;
  estado?: EstadoIntegranteViaje;
  monto_a_pagar?: number | null;
  notas_internas?: string | null;
}

export type ViajeIntegranteUpdate = Partial<Omit<ViajeIntegranteInsert, "viaje_id">>;

// === viaje_asignado ============================================================

export interface ViajeAsignadoRow {
  viaje_id: string;
  usuario_id: string;
  asignado_en: string;
}

// === viaje_costo ===============================================================

export interface ViajeCostoRow {
  id: string;
  viaje_id: string;
  concepto: string;
  monto: number;
  tarea_id: string | null;
  fijado_por: string;
  fijado_en: string;
}

export interface ViajeCostoInsert {
  id?: string;
  viaje_id: string;
  concepto: string;
  monto: number;
  tarea_id?: string | null;
  fijado_por: string;
}

// === viaje_pago ================================================================

export interface ViajePagoRow {
  id: string;
  viaje_integrante_id: string;
  monto: number;
  medio_pago: string | null;
  fecha_pago: string;
  comprobante_url: string | null;
  registrado_por: string;
  creado_en: string;
}

export interface ViajePagoInsert {
  id?: string;
  viaje_integrante_id: string;
  monto: number;
  medio_pago?: string | null;
  fecha_pago?: string;
  comprobante_url?: string | null;
  registrado_por: string;
}
