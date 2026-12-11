// Encolar mails desde el servidor, dentro de la transacción de quien
// dispara (withUser): así el mail queda registrado junto con el cambio que
// lo provocó, o no queda ninguno de los dos. RLS decide si quien llama
// puede (editor de Mails o del módulo de la plantilla).

import type postgres from "postgres";
import { armarMail } from "./armar";
import type { EventoMail } from "./eventos";
import type { Contexto } from "./plantilla";
import { contextoAlumno, validarEmail, type AlumnoMail, type ModuloMail } from "./variables";

type Tx = postgres.TransactionSql;

export type PlantillaFila = {
  id: string;
  version: number;
  modulo: ModuloMail;
  asunto: string;
  cuerpo: string;
};

export type EnvioNuevo = {
  tandaId: string | null;
  plantilla: PlantillaFila | null;
  modulo: ModuloMail;
  motivo: "tanda" | "automatico" | "prueba" | "individual";
  estudianteId: string | null;
  destinatario: string;
  asunto: string;
  texto: string;
  html: string;
  claveIdempotencia?: string | null;
  // Pasa adelante de lo que ya está en la cola (la prueba a uno mismo no
  // tiene que esperar a que termine una tanda de 2000).
  primero?: boolean;
};

// Inserta en lotes (una tanda puede tener ~2000 alumnos).
export async function insertarEnvios(tx: Tx, envios: EnvioNuevo[]): Promise<number> {
  if (envios.length === 0) return 0;
  const [{ org, yo }] = await tx<[{ org: string; yo: string | null }]>`
    select mi_organizacion_id() as org, mi_usuario_id() as yo
  `;
  let insertados = 0;
  for (let i = 0; i < envios.length; i += 500) {
    const lote = envios.slice(i, i + 500).map((e) => ({
      organizacion_id: org,
      disparado_por: yo,
      tanda_id: e.tandaId,
      plantilla_id: e.plantilla?.id ?? null,
      plantilla_version: e.plantilla?.version ?? null,
      modulo: e.modulo,
      motivo: e.motivo,
      estudiante_id: e.estudianteId,
      destinatario: e.destinatario,
      asunto: e.asunto,
      cuerpo_texto: e.texto,
      cuerpo_html: e.html,
      clave_idempotencia: e.claveIdempotencia ?? null,
      proximo_intento: e.primero ? new Date(0) : new Date(),
    }));
    const filas = await tx`
      insert into mail_envio ${tx(lote)}
      on conflict do nothing
      returning id
    `;
    insertados += filas.length;
  }
  return insertados;
}

export type ResultadoDisparo = "encolado" | "sin_plantilla" | "sin_email" | "ya_enviado";

// Manda (encola) el mail configurado para un evento, si hay uno activo.
// `clave` evita duplicados: el mismo evento del mismo alumno no se manda
// dos veces aunque se dispare de nuevo (ej. destildar y volver a tildar).
export async function dispararEvento(
  tx: Tx,
  datos: {
    evento: EventoMail;
    alumno: AlumnoMail;
    contexto?: Contexto;
    clave: string;
  },
): Promise<ResultadoDisparo> {
  const [plantilla] = await tx<PlantillaFila[]>`
    select p.id, p.version, p.modulo, p.asunto, p.cuerpo
    from mail_disparador d
    join mail_plantilla p on p.id = d.plantilla_id
    where d.organizacion_id = mi_organizacion_id()
      and d.evento = ${datos.evento} and d.activo and p.activa
  `;
  if (!plantilla) return "sin_plantilla";
  const destinatario = validarEmail(datos.alumno.email);
  if (!destinatario) return "sin_email";

  const mail = armarMail(plantilla, { ...contextoAlumno(datos.alumno), ...datos.contexto });
  const n = await insertarEnvios(tx, [
    {
      tandaId: null,
      plantilla,
      modulo: plantilla.modulo,
      motivo: "automatico",
      estudianteId: datos.alumno.id,
      destinatario,
      asunto: mail.asunto,
      texto: mail.texto,
      html: mail.html,
      claveIdempotencia: `${datos.evento}:${datos.clave}`,
    },
  ]);
  return n > 0 ? "encolado" : "ya_enviado";
}
