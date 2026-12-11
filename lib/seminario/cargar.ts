// Lectura de una edición del seminario con todo lo necesario para calcular
// condiciones y armar mails. Corre dentro de withUser: RLS recorta lo que
// cada uno ve (un profe solo recibe las inscripciones de sus comisiones).

import type postgres from "postgres";
import type { Contexto } from "@/lib/mails/plantilla";
import { leerRegla } from "./regla";
import {
  contextoSeminario,
  indexarNotas,
  type Comision,
  type Docente,
  type Edicion,
  type Evaluacion,
  type Inscripcion,
  type Materia,
  type Nota,
  type TipoSeminario,
} from "./tipos";

type Tx = postgres.TransactionSql;

export type DatosEdicion = {
  edicion: Edicion;
  materias: Materia[];
  tipos: TipoSeminario[];
  comisiones: Comision[];
  docentes: Docente[];
  evaluaciones: Evaluacion[];
  inscripciones: Inscripcion[];
  notas: Nota[];
};

export async function cargarEdicion(
  tx: Tx,
  edicionId: string,
  opciones: { incluirAnuladas?: boolean; inscripcionIds?: string[] } = {},
): Promise<DatosEdicion | null> {
  const [e] = await tx<(Omit<Edicion, "regla"> & { regla: unknown })[]>`
    select id, nombre, anio, regla, activa from seminario_edicion
    where id = ${edicionId} and organizacion_id = mi_organizacion_id()
  `;
  if (!e) return null;
  const filtroIds = opciones.inscripcionIds;

  const [materias, tipos, comisiones, docentes, evaluaciones, inscripciones, notas] = await Promise.all([
    tx<Materia[]>`
      select id, nombre, orden, activa from seminario_materia
      where organizacion_id = mi_organizacion_id() and activa
      order by orden, nombre
    `,
    tx<TipoSeminario[]>`
      select id, nombre, activo from seminario_tipo
      where organizacion_id = mi_organizacion_id()
      order by nombre
    `,
    tx<Comision[]>`
      select id, nombre from seminario_comision where edicion_id = ${edicionId}
      order by nombre
    `,
    tx<Docente[]>`
      select d.comision_id, d.materia_id, d.usuario_id, u.nombre
      from seminario_docente d
      join seminario_comision c on c.id = d.comision_id
      join usuario u on u.id = d.usuario_id
      where c.edicion_id = ${edicionId}
      order by u.nombre
    `,
    tx<Evaluacion[]>`
      select id, materia_id, nombre, tipo, recupera_id, orden from seminario_evaluacion
      where edicion_id = ${edicionId}
      order by orden, nombre
    `,
    tx<Inscripcion[]>`
      select i.id, i.estudiante_id, s.dni, s.apellido, s.nombre, s.legajo, s.carrera, s.email, s.telefono,
             i.tipo_id, i.comision_id, i.estado, i.cursando, i.autogestion_creada,
             i.autogestion_fecha::text, i.autogestion_usuario, i.observaciones, i.anulada_en::text
      from seminario_inscripcion i
      join estudiante s on s.id = i.estudiante_id
      where i.edicion_id = ${edicionId}
        ${opciones.incluirAnuladas ? tx`` : tx`and i.anulada_en is null`}
        ${filtroIds ? tx`and i.id in ${tx(filtroIds.length ? filtroIds : ["00000000-0000-0000-0000-000000000000"])}` : tx``}
      order by s.apellido, s.nombre
    `,
    tx<Nota[]>`
      select n.inscripcion_id, n.evaluacion_id, n.valor::float8 as valor, n.ausente
      from seminario_nota n
      join seminario_inscripcion i on i.id = n.inscripcion_id
      where i.edicion_id = ${edicionId}
        ${filtroIds ? tx`and i.id in ${tx(filtroIds.length ? filtroIds : ["00000000-0000-0000-0000-000000000000"])}` : tx``}
    `,
  ]);

  return {
    edicion: { ...e, regla: leerRegla(e.regla) },
    materias: [...materias],
    tipos: [...tipos],
    comisiones: [...comisiones],
    docentes: [...docentes],
    evaluaciones: [...evaluaciones],
    inscripciones: [...inscripciones],
    notas: [...notas],
  };
}

// Variables de Seminario para cada inscripción de la lista.
export function contextosDe(datos: DatosEdicion): Map<string, Contexto> {
  const notas = indexarNotas(datos.notas);
  return new Map(
    datos.inscripciones.map((i) => [
      i.id,
      contextoSeminario(i, {
        materias: datos.materias,
        evaluaciones: datos.evaluaciones,
        regla: datos.edicion.regla,
        tipos: datos.tipos,
        comisiones: datos.comisiones,
        notas: notas.get(i.id),
      }),
    ]),
  );
}

// Para Mails: variables de Seminario por estudiante, tomando su inscripción
// en la edición indicada (o la activa más reciente). Los que no se
// inscribieron no aparecen.
export async function contextosSeminarioPorEstudiante(
  tx: Tx,
  estudianteIds: string[],
  edicionId?: string | null,
): Promise<Map<string, Contexto>> {
  if (estudianteIds.length === 0) return new Map();
  const [ed] = edicionId
    ? await tx<{ id: string }[]>`
        select id from seminario_edicion where id = ${edicionId} and organizacion_id = mi_organizacion_id()
      `
    : await tx<{ id: string }[]>`
        select id from seminario_edicion
        where organizacion_id = mi_organizacion_id() and activa
        order by anio desc, creada_en desc limit 1
      `;
  if (!ed) return new Map();
  const ids = await tx<{ id: string; estudiante_id: string }[]>`
    select id, estudiante_id from seminario_inscripcion
    where edicion_id = ${ed.id} and anulada_en is null and estudiante_id in ${tx(estudianteIds)}
  `;
  if (ids.length === 0) return new Map();
  const datos = await cargarEdicion(tx, ed.id, { inscripcionIds: ids.map((i) => i.id) });
  if (!datos) return new Map();
  const porInsc = contextosDe(datos);
  return new Map(ids.map((i) => [i.estudiante_id, porInsc.get(i.id) ?? {}]));
}
