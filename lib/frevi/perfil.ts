// Perfil fijo de cada facultad: los datos que toda facultad tiene desde el
// primer día y que son propios de cada una (secretarías y sus horarios,
// contactos, deportes, otras oficinas). Al cambiar de facultad, esto es lo que
// cambia.
//
// De dónde sale:
// - lib/frevi/facultades/<codigo>.ts: el perfil inicial, en el repo.
// - frevi_facultad_perfil.datos (Supabase, 007): lo que la facultad cargó o
//   corrigió. Cada sección cargada ahí reemplaza a la del archivo.
//
// Qué llega al chat: perfilAMd() arma un bloque fijo que va al principio de la
// base. Con soloConfirmado (lo que se publica) solo entran las oficinas
// confirmadas por la facultad; lo demás queda como "falta confirmar" para que
// Frevi derive en lugar de dar un dato viejo.

export interface Oficina {
  nombre: string;
  sigla?: string;
  /** De qué se ocupa, en palabras de un alumno: "inscripciones, certificados". */
  temas?: string;
  email?: string;
  telefono?: string;
  interno?: string;
  whatsapp?: string;
  instagram?: string;
  ubicacion?: string;
  /** Texto libre: "lunes a viernes de 8 a 12 y de 14 a 21 h". */
  horario?: string;
  /** La facultad confirmó estos datos. Sin confirmar no se publican. */
  confirmado: boolean;
  /** De dónde salió el dato (para la SAE, no para el alumno). */
  fuente?: string;
}

export interface Deportes {
  inscripcion?: string;
  requisitos?: string;
  actividades: { nombre: string; detalle?: string }[];
  confirmado: boolean;
  fuente?: string;
}

export interface PerfilFacultad {
  codigo: string;
  nombre: string;
  siglas: string;
  ciudad: string;
  direccion?: string;
  sitio?: string;
  autogestion?: string;
  /** Ruta pública del logo (para el chat de alumnos). */
  logo?: string;
  /** Conmutador: "(0353) 453-7500". Los internos de cada oficina van después. */
  conmutador?: string;
  /** La secretaría que atiende Frevi y a la que se deriva. */
  sae: Oficina;
  secretarias: Oficina[];
  departamentos: Oficina[];
  otras: Oficina[];
  deportes: Deportes;
}

/** Secciones que la tabla puede reemplazar enteras. */
const SECCIONES = [
  "nombre", "siglas", "ciudad", "direccion", "sitio", "autogestion", "logo", "conmutador",
  "sae", "secretarias", "departamentos", "otras", "deportes",
] as const;

/**
 * Junta el perfil del archivo con lo cargado en la tabla: cada sección que
 * venga en `datos` reemplaza entera a la del archivo. Lo que no pasa la
 * validación se ignora (y queda en errores).
 */
export function combinarPerfil(
  base: PerfilFacultad,
  datos: unknown,
): { perfil: PerfilFacultad; errores: string[] } {
  const errores: string[] = [];
  const perfil: PerfilFacultad = structuredClone(base);
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return { perfil, errores };
  const d = datos as Record<string, unknown>;
  for (const k of Object.keys(d)) {
    if (!(SECCIONES as readonly string[]).includes(k)) errores.push(`Sección desconocida: ${k}`);
  }
  const texto = (k: (typeof SECCIONES)[number]) => {
    if (d[k] === undefined) return;
    if (typeof d[k] === "string" && (d[k] as string).trim()) (perfil as unknown as Record<string, unknown>)[k] = (d[k] as string).trim();
    else errores.push(`${k} tiene que ser un texto.`);
  };
  for (const k of ["nombre", "siglas", "ciudad", "direccion", "sitio", "autogestion", "logo", "conmutador"] as const) texto(k);

  if (d.sae !== undefined) {
    const o = validarOficina(d.sae, "sae");
    if (typeof o === "string") errores.push(o);
    else perfil.sae = o;
  }
  for (const k of ["secretarias", "departamentos", "otras"] as const) {
    if (d[k] === undefined) continue;
    if (!Array.isArray(d[k])) {
      errores.push(`${k} tiene que ser una lista.`);
      continue;
    }
    const lista: Oficina[] = [];
    (d[k] as unknown[]).forEach((x, i) => {
      const o = validarOficina(x, `${k}[${i}]`);
      if (typeof o === "string") errores.push(o);
      else lista.push(o);
    });
    perfil[k] = lista;
  }
  if (d.deportes !== undefined) {
    const dep = validarDeportes(d.deportes);
    if (typeof dep === "string") errores.push(dep);
    else perfil.deportes = dep;
  }
  return { perfil, errores };
}

const CAMPOS_OFICINA = ["nombre", "sigla", "temas", "email", "telefono", "interno", "whatsapp", "instagram", "ubicacion", "horario", "fuente"] as const;

function validarOficina(x: unknown, donde: string): Oficina | string {
  if (!x || typeof x !== "object" || Array.isArray(x)) return `${donde} tiene que ser una oficina.`;
  const o = x as Record<string, unknown>;
  if (typeof o.nombre !== "string" || !o.nombre.trim()) return `${donde}: falta el nombre.`;
  const r: Oficina = { nombre: o.nombre.trim(), confirmado: o.confirmado === true };
  for (const c of CAMPOS_OFICINA) {
    if (c === "nombre" || o[c] === undefined || o[c] === null) continue;
    if (typeof o[c] !== "string") return `${donde}.${c} tiene que ser un texto.`;
    const v = (o[c] as string).trim();
    if (v) r[c] = v;
  }
  if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) return `${donde}.email no parece un mail.`;
  return r;
}

function validarDeportes(x: unknown): Deportes | string {
  if (!x || typeof x !== "object" || Array.isArray(x)) return "deportes tiene que ser un objeto.";
  const o = x as Record<string, unknown>;
  if (!Array.isArray(o.actividades)) return "deportes.actividades tiene que ser una lista.";
  const actividades: Deportes["actividades"] = [];
  for (const a of o.actividades as unknown[]) {
    const act = a as Record<string, unknown>;
    if (!act || typeof act.nombre !== "string" || !act.nombre.trim()) return "Cada deporte necesita un nombre.";
    actividades.push({ nombre: act.nombre.trim(), ...(typeof act.detalle === "string" && act.detalle.trim() ? { detalle: act.detalle.trim() } : {}) });
  }
  const r: Deportes = { actividades, confirmado: o.confirmado === true };
  for (const c of ["inscripcion", "requisitos", "fuente"] as const) {
    if (typeof o[c] === "string" && (o[c] as string).trim()) r[c] = (o[c] as string).trim();
  }
  return r;
}

/**
 * Lo que toda facultad tiene que tener cargado y confirmado para que Frevi la
 * atienda bien. Devuelve la lista de lo que falta, en palabras de la SAE.
 */
export function faltantesPerfil(p: PerfilFacultad): string[] {
  const f: string[] = [];
  if (!p.direccion) f.push("Dirección de la facultad");
  if (!p.sitio) f.push("Sitio web");
  if (!p.conmutador) f.push("Teléfono del conmutador");
  const oficina = (o: Oficina, nombre: string) => {
    if (!o.confirmado) f.push(`${nombre}: confirmar los datos`);
    if (!o.email && !o.telefono && !o.interno && !o.whatsapp) f.push(`${nombre}: un contacto`);
    if (!o.horario) f.push(`${nombre}: horario de atención`);
  };
  oficina(p.sae, p.sae.sigla ?? p.sae.nombre);
  if (p.secretarias.length === 0) f.push("Secretarías");
  for (const s of p.secretarias) oficina(s, s.nombre);
  if (p.departamentos.length === 0) f.push("Departamentos de las carreras");
  if (!p.deportes.confirmado) f.push("Deportes: confirmar los datos");
  if (p.deportes.actividades.length === 0) f.push("Deportes: actividades");
  if (!p.deportes.inscripcion) f.push("Deportes: cómo inscribirse");
  return f;
}

/** Contacto de la SAE para las respuestas fijas ("mail o al teléfono, interno N"). */
export function contactoOficina(o: Oficina, conmutador?: string): string {
  const partes: string[] = [];
  if (o.email) partes.push(o.email);
  const tel = o.telefono ?? conmutador;
  if (tel) partes.push(`al ${tel}${o.interno ? `, interno ${o.interno}` : ""}`);
  else if (o.interno) partes.push(`al interno ${o.interno}`);
  return partes.join(" o ");
}

const lineaOficina = (o: Oficina, conmutador: string | undefined, conAviso: boolean) => {
  const datos: string[] = [];
  if (o.temas) datos.push(`Se ocupa de: ${o.temas}`);
  const contacto = contactoOficina(o, conmutador);
  if (contacto) datos.push(`Contacto: ${contacto}`);
  if (o.whatsapp) datos.push(`WhatsApp: ${o.whatsapp}`);
  if (o.instagram) datos.push(`Instagram: ${o.instagram}`);
  if (o.ubicacion) datos.push(`Dónde: ${o.ubicacion}`);
  if (o.horario) datos.push(`Horario: ${o.horario}`);
  const titulo = o.sigla ? `${o.nombre} (${o.sigla})` : o.nombre;
  const aviso = conAviso && !o.confirmado ? " [SIN CONFIRMAR por la facultad: usalo con aviso]" : "";
  return `- ${titulo}${aviso}. ${datos.join(". ")}`.trim();
};

/**
 * Bloque fijo del perfil para la base. Determinista (mismo perfil, mismo
 * texto) para no romper el caché.
 * - soloConfirmado (lo que se publica): las oficinas sin confirmar no entran;
 *   quedan nombradas en "Falta confirmar" para que Frevi derive a la SAE.
 * - sin soloConfirmado (chat de prueba en borrador): entra todo, con aviso.
 */
export function perfilAMd(p: PerfilFacultad, soloConfirmado: boolean): string {
  const usar = (o: Oficina) => o.confirmado || !soloConfirmado;
  const sinConfirmar: string[] = [];
  const lista = (titulo: string, oficinas: Oficina[]) => {
    const visibles = oficinas.filter(usar);
    oficinas.filter((o) => !usar(o)).forEach((o) => sinConfirmar.push(o.nombre));
    if (!visibles.length) return [];
    return [`${titulo}:`, ...visibles.map((o) => lineaOficina(o, p.conmutador, !soloConfirmado))];
  };

  const lineas = [
    `<perfil_facultad codigo="${p.codigo}">`,
    `Facultad: ${p.nombre} (${p.siglas}), ${p.ciudad}.`,
  ];
  if (p.direccion) lineas.push(`Dirección: ${p.direccion}.`);
  if (p.sitio) lineas.push(`Sitio: ${p.sitio}`);
  if (p.autogestion) lineas.push(`Autogestión: ${p.autogestion}`);
  if (p.conmutador) lineas.push(`Conmutador: ${p.conmutador} y después el interno.`);
  lineas.push(...lista("Secretaría que atiende a Frevi (a la que se deriva)", [p.sae]));
  lineas.push(...lista("Secretarías", p.secretarias));
  lineas.push(...lista("Departamentos", p.departamentos));
  lineas.push(...lista("Otras oficinas", p.otras));

  if (usar({ nombre: "", confirmado: p.deportes.confirmado }) && (p.deportes.actividades.length || p.deportes.inscripcion)) {
    lineas.push(`Deportes${!soloConfirmado && !p.deportes.confirmado ? " [SIN CONFIRMAR]" : ""}:`);
    if (p.deportes.inscripcion) lineas.push(`- Inscripción: ${p.deportes.inscripcion}`);
    if (p.deportes.requisitos) lineas.push(`- Requisitos: ${p.deportes.requisitos}`);
    for (const a of p.deportes.actividades) lineas.push(`- ${a.nombre}${a.detalle ? `: ${a.detalle}` : ""}`);
  } else if (soloConfirmado && !p.deportes.confirmado) {
    sinConfirmar.push("Deportes");
  }

  if (sinConfirmar.length) {
    lineas.push(`Falta confirmar (no des estos datos; derivá a la secretaría que atiende a Frevi): ${sinConfirmar.join(", ")}.`);
  }
  lineas.push("</perfil_facultad>");
  return lineas.join("\n");
}

/** Lo que usan los textos fijos (saludo, derivación, rechazo, tope de gasto). */
export interface TextosFacultad {
  codigo: string;
  /** "UTN Facultad Regional Villa María" */
  nombreLargo: string;
  /** "UTN FRVM" */
  siglas: string;
  /** "SAE" */
  siglaSae: string;
  /** "Secretaría de Asuntos Estudiantiles" */
  nombreSae: string;
  /** "sae@frvm.utn.edu.ar o al (353) 453-7500, interno 301" */
  contactoSae: string;
}

export function textosDePerfil(p: PerfilFacultad): TextosFacultad {
  return {
    codigo: p.codigo,
    nombreLargo: p.nombre.startsWith("UTN") ? p.nombre : `UTN ${p.nombre}`,
    siglas: p.siglas,
    siglaSae: p.sae.sigla ?? p.sae.nombre,
    nombreSae: p.sae.nombre,
    contactoSae: contactoOficina(p.sae, p.conmutador),
  };
}
