"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { withUser } from "@/lib/db";
import { logger } from "@/lib/logger";
import { procesarCola } from "@/lib/mails/cola";
import { dispararEvento } from "@/lib/mails/encolar";
import { requirePermiso, requireSeccion } from "@/lib/sesion";
import { cargarEdicion, contextosDe } from "@/lib/seminario/cargar";
import { sanearFilasSeminario, type FilaSeminario } from "@/lib/seminario/importacion";
import { leerRegla, type Regla } from "@/lib/seminario/regla";
import {
  EVALUACIONES_SUGERIDAS,
  MATERIAS_SUGERIDAS,
  TIPOS_SUGERIDOS,
  type EstadoInscripcion,
  type HistorialNota,
} from "@/lib/seminario/tipos";

// Las validaciones esperables vuelven como { error } (en producción Next
// oculta el mensaje de un throw). Los permisos tiran ErrorDeUsuario. RLS
// vuelve a chequear todo en la base: un profe solo puede escribir notas de
// sus comisiones y materias aunque arme el pedido a mano.
type Resultado<T = object> = ({ ok: true } & T) | { error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const codigoPg = (e: unknown) => (e as { code?: string } | null)?.code;
const limpio = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

type Tx = Parameters<Parameters<typeof withUser>[1]>[0];

function procesarMailsDespues() {
  after(async () => {
    try {
      await procesarCola();
    } catch (e) {
      logger.error("procesarCola (seminario) falló", { error: e instanceof Error ? e.message : String(e) });
    }
  });
}

// ── Ediciones y configuración ────────────────────────────────────────────────

// Crea la edición con lo mínimo para empezar a cargar: las materias y tipos
// sugeridos (si la organización todavía no tiene), dos parciales por materia
// y una comisión. Todo se puede cambiar después.
export async function crearEdicion(nombre: string, anio: number): Promise<Resultado<{ id: string }>> {
  const session = await requirePermiso("seminario", "editor");
  const n = limpio(nombre, 80);
  if (!n) return { error: "Poné un nombre (por ejemplo, Seminario 2027)." };
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) return { error: "Año inválido." };
  try {
    const id = await withUser(session.user.id, async (tx) => {
      const [ed] = await tx<{ id: string }[]>`
        insert into seminario_edicion (organizacion_id, nombre, anio)
        values (mi_organizacion_id(), ${n}, ${anio}) returning id
      `;
      const [{ hay }] = await tx<[{ hay: boolean }]>`
        select exists (select 1 from seminario_materia where organizacion_id = mi_organizacion_id()) as hay
      `;
      if (!hay) {
        for (const [i, m] of MATERIAS_SUGERIDAS.entries()) {
          await tx`insert into seminario_materia (organizacion_id, nombre, orden) values (mi_organizacion_id(), ${m}, ${i})`;
        }
        for (const t of TIPOS_SUGERIDOS) {
          await tx`insert into seminario_tipo (organizacion_id, nombre) values (mi_organizacion_id(), ${t}) on conflict do nothing`;
        }
      }
      const materias = await tx<{ id: string }[]>`
        select id from seminario_materia where organizacion_id = mi_organizacion_id() and activa order by orden, nombre
      `;
      for (const m of materias) {
        for (const [i, e] of EVALUACIONES_SUGERIDAS.entries()) {
          await tx`
            insert into seminario_evaluacion (organizacion_id, edicion_id, materia_id, nombre, orden)
            values (mi_organizacion_id(), ${ed.id}, ${m.id}, ${e}, ${i})
          `;
        }
      }
      await tx`insert into seminario_comision (organizacion_id, edicion_id, nombre) values (mi_organizacion_id(), ${ed.id}, 'Comisión 1')`;
      return ed.id;
    });
    revalidatePath("/seminario");
    return { ok: true, id };
  } catch (e) {
    if (codigoPg(e) === "23505") return { error: "Ya hay una edición con ese nombre." };
    throw e;
  }
}

export async function actualizarEdicion(
  edicionId: string,
  datos: { nombre: string; activa: boolean; regla: Regla },
): Promise<Resultado> {
  const session = await requirePermiso("seminario", "editor");
  if (!esUuid(edicionId)) return { error: "Edición inválida." };
  const n = limpio(datos.nombre, 80);
  if (!n) return { error: "El nombre no puede quedar vacío." };
  const regla = leerRegla(datos.regla);
  try {
    await withUser(session.user.id, (tx) => tx`
      update seminario_edicion set nombre = ${n}, activa = ${datos.activa === true}, regla = ${tx.json(regla)}
      where id = ${edicionId} and organizacion_id = mi_organizacion_id()
    `);
  } catch (e) {
    if (codigoPg(e) === "23505") return { error: "Ya hay una edición con ese nombre." };
    throw e;
  }
  revalidatePath("/seminario");
  return { ok: true };
}

export async function crearComision(edicionId: string, nombre: string): Promise<Resultado> {
  const session = await requirePermiso("seminario", "editor");
  const n = limpio(nombre, 80);
  if (!esUuid(edicionId) || !n) return { error: "Poné un nombre para la comisión." };
  try {
    await withUser(session.user.id, (tx) => tx`
      insert into seminario_comision (organizacion_id, edicion_id, nombre)
      values (mi_organizacion_id(), ${edicionId}, ${n})
    `);
  } catch (e) {
    if (codigoPg(e) === "23505") return { error: "Ya hay una comisión con ese nombre." };
    throw e;
  }
  revalidatePath("/seminario");
  return { ok: true };
}

export async function renombrarComision(comisionId: string, nombre: string): Promise<Resultado> {
  const session = await requirePermiso("seminario", "editor");
  const n = limpio(nombre, 80);
  if (!esUuid(comisionId) || !n) return { error: "Poné un nombre para la comisión." };
  try {
    await withUser(session.user.id, (tx) => tx`
      update seminario_comision set nombre = ${n}
      where id = ${comisionId} and organizacion_id = mi_organizacion_id()
    `);
  } catch (e) {
    if (codigoPg(e) === "23505") return { error: "Ya hay una comisión con ese nombre." };
    throw e;
  }
  revalidatePath("/seminario");
  return { ok: true };
}

export async function asignarDocente(
  comisionId: string,
  materiaId: string,
  usuarioId: string,
  asignar: boolean,
): Promise<Resultado> {
  const session = await requirePermiso("seminario", "editor");
  if (![comisionId, materiaId, usuarioId].every(esUuid)) return { error: "Datos inválidos." };
  await withUser(session.user.id, (tx) =>
    asignar
      ? tx`
          insert into seminario_docente (comision_id, materia_id, usuario_id)
          values (${comisionId}, ${materiaId}, ${usuarioId}) on conflict do nothing
        `
      : tx`
          delete from seminario_docente
          where comision_id = ${comisionId} and materia_id = ${materiaId} and usuario_id = ${usuarioId}
        `,
  );
  revalidatePath("/seminario");
  return { ok: true };
}

export async function crearEvaluacion(
  edicionId: string,
  materiaId: string,
  nombre: string,
  recuperaId: string | null,
): Promise<Resultado> {
  const session = await requirePermiso("seminario", "editor");
  const n = limpio(nombre, 60);
  if (!esUuid(edicionId) || !esUuid(materiaId) || !n) return { error: "Poné un nombre (por ejemplo, Parcial 3)." };
  const recupera = esUuid(recuperaId) ? recuperaId : null;
  try {
    await withUser(session.user.id, async (tx) => {
      if (recupera) {
        const [p] = await tx`
          select 1 from seminario_evaluacion
          where id = ${recupera} and edicion_id = ${edicionId} and materia_id = ${materiaId} and tipo = 'parcial'
        `;
        if (!p) throw new Error("recupera");
      }
      await tx`
        insert into seminario_evaluacion (organizacion_id, edicion_id, materia_id, nombre, tipo, recupera_id, orden)
        values (
          mi_organizacion_id(), ${edicionId}, ${materiaId}, ${n},
          ${recupera ? "recuperatorio" : "parcial"}, ${recupera},
          (select coalesce(max(orden), -1) + 1 from seminario_evaluacion where edicion_id = ${edicionId} and materia_id = ${materiaId})
        )
      `;
    });
  } catch (e) {
    if (codigoPg(e) === "23505") return { error: "Esa materia ya tiene una evaluación con ese nombre." };
    if (e instanceof Error && e.message === "recupera") return { error: "El parcial a recuperar no es de esa materia." };
    throw e;
  }
  revalidatePath("/seminario");
  return { ok: true };
}

export async function renombrarEvaluacion(evaluacionId: string, nombre: string): Promise<Resultado> {
  const session = await requirePermiso("seminario", "editor");
  const n = limpio(nombre, 60);
  if (!esUuid(evaluacionId) || !n) return { error: "El nombre no puede quedar vacío." };
  try {
    await withUser(session.user.id, (tx) => tx`
      update seminario_evaluacion set nombre = ${n}
      where id = ${evaluacionId} and organizacion_id = mi_organizacion_id()
    `);
  } catch (e) {
    if (codigoPg(e) === "23505") return { error: "Esa materia ya tiene una evaluación con ese nombre." };
    throw e;
  }
  revalidatePath("/seminario");
  return { ok: true };
}

export async function crearCatalogo(tipo: "materia" | "tipo", nombre: string): Promise<Resultado> {
  const session = await requirePermiso("seminario", "editor");
  const n = limpio(nombre, 80);
  if (!n) return { error: "Poné un nombre." };
  try {
    await withUser(session.user.id, (tx) =>
      tipo === "materia"
        ? tx`
            insert into seminario_materia (organizacion_id, nombre, orden)
            values (mi_organizacion_id(), ${n},
              (select coalesce(max(orden), -1) + 1 from seminario_materia where organizacion_id = mi_organizacion_id()))
          `
        : tx`insert into seminario_tipo (organizacion_id, nombre) values (mi_organizacion_id(), ${n})`,
    );
  } catch (e) {
    if (codigoPg(e) === "23505") return { error: "Ya existe con ese nombre." };
    throw e;
  }
  revalidatePath("/seminario");
  return { ok: true };
}

export async function cambiarActivoCatalogo(tipo: "materia" | "tipo", id: string, activo: boolean): Promise<Resultado> {
  const session = await requirePermiso("seminario", "editor");
  if (!esUuid(id)) return { error: "Dato inválido." };
  await withUser(session.user.id, (tx) =>
    tipo === "materia"
      ? tx`update seminario_materia set activa = ${activo} where id = ${id} and organizacion_id = mi_organizacion_id()`
      : tx`update seminario_tipo set activo = ${activo} where id = ${id} and organizacion_id = mi_organizacion_id()`,
  );
  revalidatePath("/seminario");
  return { ok: true };
}

// ── Inscripciones ────────────────────────────────────────────────────────────

export type DatosInscripcion = {
  dni: string;
  apellido: string;
  nombre: string;
  legajo: string;
  carrera: string;
  email: string;
  telefono: string;
  tipo_id: string | null;
  comision_id: string | null;
  estado: EstadoInscripcion;
  cursando: boolean;
  autogestion_creada: boolean;
  autogestion_fecha: string | null;
  autogestion_usuario: string;
  observaciones: string;
};

const ESTADOS: EstadoInscripcion[] = ["preinscripto", "inscripto", "baja"];

function validarDatos(d: DatosInscripcion): string | null {
  if (!/^[0-9]{6,9}$/.test(String(d.dni ?? "").replace(/\D/g, ""))) return "El DNI tiene que tener entre 6 y 9 números.";
  if (!limpio(d.apellido, 120)) return "Falta el apellido.";
  const email = limpio(d.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "El mail no parece válido.";
  if (!ESTADOS.includes(d.estado)) return "Estado inválido.";
  if (d.autogestion_fecha && !/^\d{4}-\d{2}-\d{2}$/.test(d.autogestion_fecha)) return "Fecha inválida.";
  return null;
}

// Alta o edición de un ingresante. El estudiante se identifica por DNI: si
// ya está en el padrón (por ejemplo, por Becas) se actualizan sus datos.
// Si la autogestión pasa a "creada" y hay un mail automático configurado
// para ese evento, se encola (una sola vez por inscripción).
export async function guardarInscripcion(
  edicionId: string,
  inscripcionId: string | null,
  d: DatosInscripcion,
): Promise<Resultado<{ id: string; mail: string | null }>> {
  const session = await requirePermiso("seminario", "editor");
  if (!esUuid(edicionId)) return { error: "Edición inválida." };
  const invalido = validarDatos(d);
  if (invalido) return { error: invalido };
  const dni = String(d.dni).replace(/\D/g, "").replace(/^0+/, "");
  const tipo = esUuid(d.tipo_id) ? d.tipo_id : null;
  const comision = esUuid(d.comision_id) ? d.comision_id : null;
  const opc = (v: string, max: number) => limpio(v, max) || null;
  // Al editar se guarda lo que muestra el formulario (borrar un dato lo
  // borra). En un alta, si el DNI ya estaba en el padrón (por ejemplo, por
  // Becas), lo que se deja vacío no pisa lo que había.
  const editando = inscripcionId !== null;

  try {
    const r = await withUser(session.user.id, async (tx) => {
      const [est] = await tx<{ id: string }[]>`
        insert into estudiante (organizacion_id, dni, apellido, nombre, legajo, carrera, email, telefono)
        values (mi_organizacion_id(), ${dni}, ${limpio(d.apellido, 120)}, ${limpio(d.nombre, 120)},
                ${opc(d.legajo, 30)}, ${opc(d.carrera, 120)}, ${opc(d.email, 200)?.toLowerCase() ?? null}, ${opc(d.telefono, 40)})
        on conflict (organizacion_id, dni) do update set
          apellido = excluded.apellido,
          nombre = case when ${editando} then excluded.nombre else coalesce(nullif(excluded.nombre, ''), estudiante.nombre) end,
          legajo = case when ${editando} then excluded.legajo else coalesce(excluded.legajo, estudiante.legajo) end,
          carrera = case when ${editando} then excluded.carrera else coalesce(excluded.carrera, estudiante.carrera) end,
          email = case when ${editando} then excluded.email else coalesce(excluded.email, estudiante.email) end,
          telefono = case when ${editando} then excluded.telefono else coalesce(excluded.telefono, estudiante.telefono) end
        returning id
      `;

      let antes: { autogestion_creada: boolean } | undefined;
      if (inscripcionId) {
        if (!esUuid(inscripcionId)) return { error: "Inscripción inválida." };
        [antes] = await tx<{ autogestion_creada: boolean }[]>`
          select autogestion_creada from seminario_inscripcion
          where id = ${inscripcionId} and edicion_id = ${edicionId} and anulada_en is null
        `;
        if (!antes) return { error: "La inscripción no existe o fue anulada." };
      }

      const valores = {
        tipo_id: tipo,
        comision_id: comision,
        estado: d.estado,
        cursando: d.cursando === true,
        autogestion_creada: d.autogestion_creada === true,
        autogestion_fecha: d.autogestion_creada ? (d.autogestion_fecha ?? null) : null,
        autogestion_usuario: d.autogestion_creada ? opc(d.autogestion_usuario, 80) : null,
        observaciones: opc(d.observaciones, 2000),
      };

      const [insc] = inscripcionId
        ? await tx<{ id: string }[]>`
            update seminario_inscripcion set
              estudiante_id = ${est.id}, tipo_id = ${valores.tipo_id}, comision_id = ${valores.comision_id},
              estado = ${valores.estado}, cursando = ${valores.cursando},
              autogestion_creada = ${valores.autogestion_creada}, autogestion_fecha = ${valores.autogestion_fecha},
              autogestion_usuario = ${valores.autogestion_usuario}, observaciones = ${valores.observaciones},
              actualizada_en = now(), actualizada_por = mi_usuario_id()
            where id = ${inscripcionId}
            returning id
          `
        : await tx<{ id: string }[]>`
            insert into seminario_inscripcion
              (organizacion_id, edicion_id, estudiante_id, tipo_id, comision_id, estado, cursando,
               autogestion_creada, autogestion_fecha, autogestion_usuario, observaciones, actualizada_por)
            values (mi_organizacion_id(), ${edicionId}, ${est.id}, ${valores.tipo_id}, ${valores.comision_id},
                    ${valores.estado}, ${valores.cursando}, ${valores.autogestion_creada}, ${valores.autogestion_fecha},
                    ${valores.autogestion_usuario}, ${valores.observaciones}, mi_usuario_id())
            returning id
          `;

      let mail: string | null = null;
      if (valores.autogestion_creada && !antes?.autogestion_creada) {
        mail = await dispararAutogestion(tx, edicionId, insc.id);
      }
      return { ok: true as const, id: insc.id, mail };
    });
    if ("ok" in r) {
      if (r.mail === "encolado") procesarMailsDespues();
      revalidatePath("/seminario");
    }
    return r;
  } catch (e) {
    if (codigoPg(e) === "23505") return { error: "Ese DNI ya está inscripto en esta edición." };
    throw e;
  }
}

async function dispararAutogestion(tx: Tx, edicionId: string, inscripcionId: string): Promise<string> {
  const datos = await cargarEdicion(tx, edicionId, { inscripcionIds: [inscripcionId] });
  const insc = datos?.inscripciones[0];
  if (!datos || !insc) return "sin_datos";
  try {
    return await dispararEvento(tx, {
      evento: "seminario.autogestion_creada",
      alumno: {
        id: insc.estudiante_id,
        dni: insc.dni,
        apellido: insc.apellido,
        nombre: insc.nombre,
        legajo: insc.legajo,
        carrera: insc.carrera,
        email: insc.email,
      },
      contexto: contextosDe(datos).get(inscripcionId),
      clave: inscripcionId,
    });
  } catch (e) {
    // Sin permiso para encolar mails (RLS) no se frena la carga.
    logger.warn("no se pudo encolar el mail de autogestión", { error: e instanceof Error ? e.message : String(e) });
    return "error";
  }
}

// "Borrar" = anular: la inscripción y sus notas quedan, con quién y cuándo.
export async function anularInscripcion(inscripcionId: string, anular: boolean): Promise<Resultado> {
  const session = await requirePermiso("seminario", "editor");
  if (!esUuid(inscripcionId)) return { error: "Inscripción inválida." };
  await withUser(session.user.id, (tx) =>
    anular
      ? tx`
          update seminario_inscripcion set anulada_en = now(), anulada_por = mi_usuario_id()
          where id = ${inscripcionId} and anulada_en is null
        `
      : tx`
          update seminario_inscripcion set anulada_en = null, anulada_por = null
          where id = ${inscripcionId}
        `,
  );
  revalidatePath("/seminario");
  return { ok: true };
}

// ── Notas ────────────────────────────────────────────────────────────────────

// Guarda una celda de la grilla. Vacía = sin nota (la fila queda con valor
// nulo: el historial conserva lo que había). La puede cargar un editor o el
// profe de esa comisión y materia; RLS es quien lo hace cumplir.
export async function guardarNota(
  inscripcionId: string,
  evaluacionId: string,
  valor: number | null,
  ausente: boolean,
): Promise<Resultado> {
  const session = await requireSeccion("seminario");
  if (!esUuid(inscripcionId) || !esUuid(evaluacionId)) return { error: "Datos inválidos." };
  if (ausente) valor = null;
  if (valor !== null && (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0 || valor > 10)) {
    return { error: "La nota va de 0 a 10." };
  }
  if (valor !== null) valor = Math.round(valor * 100) / 100;

  const ok = await withUser(session.user.id, async (tx) => {
    const [{ puede }] = await tx<[{ puede: boolean }]>`
      select puedo_cargar_nota(${inscripcionId}, ${evaluacionId}) as puede
    `;
    if (!puede) return false;
    await tx`
      insert into seminario_nota (inscripcion_id, evaluacion_id, valor, ausente, cargada_por)
      values (${inscripcionId}, ${evaluacionId}, ${valor}, ${ausente === true}, mi_usuario_id())
      on conflict (inscripcion_id, evaluacion_id) do update set
        valor = excluded.valor, ausente = excluded.ausente,
        cargada_por = excluded.cargada_por, cargada_en = now()
      where seminario_nota.valor is distinct from excluded.valor
         or seminario_nota.ausente <> excluded.ausente
    `;
    return true;
  });
  if (!ok) return { error: "No podés cargar notas de esa comisión o materia." };
  // Para que Ingresantes y la ficha muestren la condición nueva. La grilla
  // conserva su estado (no se remonta).
  revalidatePath("/seminario");
  return { ok: true };
}

export async function obtenerHistorial(inscripcionId: string): Promise<HistorialNota[]> {
  const session = await requireSeccion("seminario");
  if (!esUuid(inscripcionId)) return [];
  return withUser(session.user.id, async (tx) => [
    ...(await tx<HistorialNota[]>`
      select ev.nombre as evaluacion, m.nombre as materia,
             h.valor_anterior::float8 as valor_anterior, h.ausente_anterior,
             h.valor_nuevo::float8 as valor_nuevo, h.ausente_nuevo,
             u.nombre as usuario, h.cambiado_en::text as cambiado_en
      from seminario_nota_historial h
      join seminario_evaluacion ev on ev.id = h.evaluacion_id
      join seminario_materia m on m.id = ev.materia_id
      left join usuario u on u.id = h.usuario_id
      where h.inscripcion_id = ${inscripcionId}
      order by h.cambiado_en desc, h.id desc
      limit 200
    `),
  ]);
}

// ── Importación del Excel ────────────────────────────────────────────────────

export type VistaImportacionSeminario = {
  estudiantesNuevos: number;
  inscripcionesNuevas: number;
  yaInscriptos: number;
  notas: number;
  notasQueCambian: number;
  comisionesNuevas: string[];
  tiposNuevos: string[];
};

async function evaluacionesDe(tx: Tx, edicionId: string): Promise<Set<string>> {
  const evs = await tx<{ id: string }[]>`select id from seminario_evaluacion where edicion_id = ${edicionId}`;
  return new Set(evs.map((e) => e.id));
}

function nombresNuevos(nombres: (string | null)[], existentes: { nombre: string }[]): string[] {
  const ya = new Set(existentes.map((e) => e.nombre.toLowerCase()));
  const nuevos = new Map<string, string>();
  for (const n of nombres) if (n && !ya.has(n.toLowerCase())) nuevos.set(n.toLowerCase(), n);
  return [...nuevos.values()];
}

async function analizar(tx: Tx, edicionId: string, filas: FilaSeminario[]) {
  const dnis = filas.map((f) => f.dni);
  const [estudiantes, inscripciones, comisiones, tipos, notas] = await Promise.all([
    tx<{ id: string; dni: string }[]>`
      select id, dni from estudiante where organizacion_id = mi_organizacion_id() and dni in ${tx(dnis)}
    `,
    tx<{ id: string; dni: string; anulada: boolean }[]>`
      select i.id, e.dni, i.anulada_en is not null as anulada from seminario_inscripcion i
      join estudiante e on e.id = i.estudiante_id
      where i.edicion_id = ${edicionId} and e.dni in ${tx(dnis)}
    `,
    tx<{ id: string; nombre: string }[]>`select id, nombre from seminario_comision where edicion_id = ${edicionId}`,
    tx<{ id: string; nombre: string }[]>`select id, nombre from seminario_tipo where organizacion_id = mi_organizacion_id()`,
    tx<{ dni: string; evaluacion_id: string; valor: number | null; ausente: boolean }[]>`
      select e.dni, n.evaluacion_id, n.valor::float8 as valor, n.ausente
      from seminario_nota n
      join seminario_inscripcion i on i.id = n.inscripcion_id
      join estudiante e on e.id = i.estudiante_id
      where i.edicion_id = ${edicionId} and e.dni in ${tx(dnis)}
    `,
  ]);
  return { estudiantes, inscripciones, comisiones, tipos, notas };
}

export async function previsualizarImportacionSeminario(
  edicionId: string,
  entrada: unknown,
): Promise<Resultado<{ vista: VistaImportacionSeminario }>> {
  const session = await requirePermiso("seminario", "editor");
  if (!esUuid(edicionId)) return { error: "Edición inválida." };
  return withUser(session.user.id, async (tx) => {
    const filas = sanearFilasSeminario(entrada, await evaluacionesDe(tx, edicionId));
    if (!filas) return { error: "El archivo tiene demasiadas filas o un formato inesperado." };
    if (filas.length === 0) return { error: "No hay filas con DNI para importar." };
    const a = await analizar(tx, edicionId, filas);
    const conEstudiante = new Set(a.estudiantes.map((e) => e.dni));
    const inscriptos = new Set(a.inscripciones.map((i) => i.dni));
    const notaActual = new Map(a.notas.map((n) => [`${n.dni}:${n.evaluacion_id}`, n]));
    let notas = 0;
    let cambian = 0;
    for (const f of filas) {
      for (const [ev, n] of Object.entries(f.notas)) {
        notas++;
        const actual = notaActual.get(`${f.dni}:${ev}`);
        if (actual && (actual.valor !== n.valor || actual.ausente !== n.ausente)) cambian++;
      }
    }
    return {
      ok: true as const,
      vista: {
        estudiantesNuevos: filas.filter((f) => !conEstudiante.has(f.dni)).length,
        inscripcionesNuevas: filas.filter((f) => !inscriptos.has(f.dni)).length,
        yaInscriptos: filas.filter((f) => inscriptos.has(f.dni)).length,
        notas,
        notasQueCambian: cambian,
        comisionesNuevas: nombresNuevos(filas.map((f) => f.comision), a.comisiones),
        tiposNuevos: nombresNuevos(filas.map((f) => f.tipo), a.tipos),
      },
    };
  });
}

// Importa en una sola transacción. No dispara mails automáticos: es la
// carga del Excel que ya existía, esos alumnos ya recibieron lo suyo.
export async function aplicarImportacionSeminario(
  edicionId: string,
  entrada: unknown,
): Promise<Resultado<{ inscriptos: number; notas: number }>> {
  const session = await requirePermiso("seminario", "editor");
  if (!esUuid(edicionId)) return { error: "Edición inválida." };
  const r = await withUser(session.user.id, async (tx) => {
    const filas = sanearFilasSeminario(entrada, await evaluacionesDe(tx, edicionId));
    if (!filas || filas.length === 0) return { error: "No hay filas para importar." };
    const a = await analizar(tx, edicionId, filas);

    // 1. Comisiones y tipos que falten, por nombre.
    for (const n of nombresNuevos(filas.map((f) => f.comision), a.comisiones)) {
      await tx`insert into seminario_comision (organizacion_id, edicion_id, nombre) values (mi_organizacion_id(), ${edicionId}, ${n})`;
    }
    for (const n of nombresNuevos(filas.map((f) => f.tipo), a.tipos)) {
      await tx`insert into seminario_tipo (organizacion_id, nombre) values (mi_organizacion_id(), ${n})`;
    }
    const comisiones = await tx<{ id: string; nombre: string }[]>`select id, nombre from seminario_comision where edicion_id = ${edicionId}`;
    const tipos = await tx<{ id: string; nombre: string }[]>`select id, nombre from seminario_tipo where organizacion_id = mi_organizacion_id()`;
    const idPorNombre = (lista: { id: string; nombre: string }[], n: string | null) =>
      n ? (lista.find((x) => x.nombre.toLowerCase() === n.toLowerCase())?.id ?? null) : null;

    // 2. Estudiantes: lo que trae el archivo completa sin pisar con vacíos.
    const datos = filas.map((f) => ({
      dni: f.dni,
      apellido: f.apellido,
      nombre: f.nombre,
      legajo: f.legajo,
      carrera: f.carrera,
      email: f.email,
      telefono: f.telefono,
      comision_id: idPorNombre(comisiones, f.comision),
      tipo_id: idPorNombre(tipos, f.tipo),
      autogestion: f.autogestion,
    }));
    await tx`
      insert into estudiante (organizacion_id, dni, apellido, nombre, legajo, carrera, email, telefono)
      select mi_organizacion_id(), x.dni, x.apellido, coalesce(x.nombre, ''), x.legajo, x.carrera, x.email, x.telefono
      from jsonb_to_recordset(${tx.json(datos)})
        as x(dni text, apellido text, nombre text, legajo text, carrera text, email text, telefono text)
      on conflict (organizacion_id, dni) do update set
        apellido = case when estudiante.nombre = '' and excluded.nombre <> '' then excluded.apellido else estudiante.apellido end,
        nombre   = case when estudiante.nombre = '' and excluded.nombre <> '' then excluded.nombre else estudiante.nombre end,
        legajo   = coalesce(excluded.legajo, estudiante.legajo),
        carrera  = coalesce(excluded.carrera, estudiante.carrera),
        email    = coalesce(excluded.email, estudiante.email),
        telefono = coalesce(excluded.telefono, estudiante.telefono)
    `;

    // 3. Inscripciones (las anuladas no se reviven solas).
    const inscriptos = await tx<{ id: string }[]>`
      insert into seminario_inscripcion
        (organizacion_id, edicion_id, estudiante_id, tipo_id, comision_id, autogestion_creada, actualizada_por)
      select mi_organizacion_id(), ${edicionId}, e.id, x.tipo_id, x.comision_id, coalesce(x.autogestion, false), mi_usuario_id()
      from jsonb_to_recordset(${tx.json(datos)}) as x(dni text, tipo_id uuid, comision_id uuid, autogestion boolean)
      join estudiante e on e.organizacion_id = mi_organizacion_id() and e.dni = x.dni
      on conflict (edicion_id, estudiante_id) do update set
        tipo_id = coalesce(excluded.tipo_id, seminario_inscripcion.tipo_id),
        comision_id = coalesce(excluded.comision_id, seminario_inscripcion.comision_id),
        autogestion_creada = seminario_inscripcion.autogestion_creada or excluded.autogestion_creada,
        actualizada_en = now(), actualizada_por = mi_usuario_id()
      where seminario_inscripcion.anulada_en is null
      returning id
    `;

    // 4. Notas: solo las que cambian (el trigger deja cada cambio en el historial).
    const notas = filas.flatMap((f) =>
      Object.entries(f.notas).map(([evaluacion_id, n]) => ({ dni: f.dni, evaluacion_id, valor: n.valor, ausente: n.ausente })),
    );
    let cargadas = 0;
    if (notas.length > 0) {
      const res = await tx`
        insert into seminario_nota (inscripcion_id, evaluacion_id, valor, ausente, cargada_por)
        select i.id, x.evaluacion_id, x.valor, x.ausente, mi_usuario_id()
        from jsonb_to_recordset(${tx.json(notas)}) as x(dni text, evaluacion_id uuid, valor numeric, ausente boolean)
        join estudiante e on e.organizacion_id = mi_organizacion_id() and e.dni = x.dni
        join seminario_inscripcion i on i.estudiante_id = e.id and i.edicion_id = ${edicionId} and i.anulada_en is null
        on conflict (inscripcion_id, evaluacion_id) do update set
          valor = excluded.valor, ausente = excluded.ausente, cargada_por = excluded.cargada_por, cargada_en = now()
        where seminario_nota.valor is distinct from excluded.valor or seminario_nota.ausente <> excluded.ausente
      `;
      cargadas = res.count;
    }
    return { ok: true as const, inscriptos: inscriptos.length, notas: cargadas };
  });
  if ("ok" in r) revalidatePath("/seminario");
  return r;
}
