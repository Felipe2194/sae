// Corridas del set de pruebas desde el SAE (etapa 3 del plan de crecimiento).
//
// "Correr pruebas" en la bandeja prueba lo APROBADO (lo que se publicaría) con
// cada pregunta de prueba activa, y un modelo juez marca cada respuesta. Son
// decenas de llamadas, más de lo que dura un pedido, así que la ruta
// /api/frevi/pruebas arranca la corrida y la sigue en segundo plano; cada
// resultado se guarda apenas llega y la pantalla muestra el avance.
//
// Al publicar desde la bandeja, decidirPublicacion() (regresiones.ts) compara
// con la corrida de la publicación anterior.

import type Anthropic from "@anthropic-ai/sdk";
import type { Db } from "./repo";
import { contenidoActual, type ContenidoFrevi } from "./repo";
import { conOrganizacion } from "./db-frevi";
import { armarPedido, fechaHoyArgentina } from "./pedido";
import { clienteAnthropic, responderFrevi } from "./chat";
import { juzgar, type Juicio, type Veredicto } from "./pruebas";
import type { PruebaArchivo } from "./archivos";
import {
  CORRIDA_VENCIDA_MIN,
  contarVeredictos,
  enParalelo,
  huellaContenido,
  regresiones,
  type CorridaParaPublicar,
  type ResultadoPrueba,
} from "./regresiones";

export interface PruebaActiva extends PruebaArchivo {
  id: string;
}

export interface Corrida {
  id: string;
  estado: "corriendo" | "terminada" | "error" | "cortada";
  total: number | null;
  hechas: number;
  baseHash: string | null;
  error: string | null;
  creadoEl: Date;
  terminadoEl: Date | null;
  resumen: { costo_usd?: number } | null;
}

export async function pruebasActivas(db: Db): Promise<PruebaActiva[]> {
  const filas = await db<{ id: string; codigo: string; tema: string; pregunta: string; debe_decir: string; no_debe: string }[]>`
    select id, codigo, tema, pregunta, debe_decir, no_debe from frevi_pruebas where activa order by codigo`;
  return filas.map((f) => {
    const [tema, subtema = ""] = f.tema.split("·").map((s) => s.trim());
    return { ...f, tema, subtema };
  });
}

/** Da por cortadas las corridas que quedaron "corriendo" (la función se cortó o se cayó). */
async function cortarVencidas(db: Db) {
  await db`
    update frevi_corridas set estado = 'cortada', terminado_el = now(),
           error = 'Se cortó antes de terminar.'
    where estado = 'corriendo' and creado_el < now() - make_interval(mins => ${CORRIDA_VENCIDA_MIN})`;
}

export type Inicio =
  | { corridaId: string; contenido: ContenidoFrevi; pruebas: PruebaActiva[] }
  | { error: string };

/** Crea la corrida (una sola en marcha por organización) y devuelve lo que hay que probar. */
export async function iniciarCorrida(db: Db, usuarioId: string): Promise<Inicio> {
  await cortarVencidas(db);
  const [enMarcha] = await db`select 1 from frevi_corridas where estado = 'corriendo'`;
  if (enMarcha) return { error: "Ya hay una corrida en marcha. Esperá a que termine." };
  const contenido = await contenidoActual(db, true);
  if (!contenido) return { error: "No hay instrucciones aprobadas para probar." };
  const pruebas = await pruebasActivas(db);
  if (!pruebas.length) return { error: "No hay pruebas activas." };
  const [c] = await db<{ id: string }[]>`
    insert into frevi_corridas (organizacion_id, modo, ejecutado_por, estado, total, base_hash)
    values (frevi_org_actual(), 'borrador', ${usuarioId}, 'corriendo', ${pruebas.length},
            ${huellaContenido(contenido.instrucciones, contenido.baseMd)})
    on conflict do nothing
    returning id`;
  if (!c) return { error: "Ya hay una corrida en marcha. Esperá a que termine." };
  return { corridaId: c.id, contenido, pruebas };
}

export interface Probador {
  responder: (pedido: Anthropic.MessageCreateParamsNonStreaming) => Promise<{ texto: string; costoUsd: number }>;
  juzgar: (prueba: PruebaArchivo, respuesta: string) => Promise<Juicio>;
}

function probadorReal(): Probador {
  const cliente = clienteAnthropic();
  return {
    responder: (pedido) => responderFrevi(pedido, undefined, cliente),
    juzgar: (prueba, respuesta) => juzgar(cliente, prueba, respuesta),
  };
}

/**
 * Corre todas las pruebas y guarda cada resultado apenas llega. Pensado para
 * correr en segundo plano (after() en la ruta). Nunca tira: un error deja la
 * corrida en estado "error" con el motivo.
 */
export async function correrPruebas(
  organizacionId: string,
  corridaId: string,
  contenido: ContenidoFrevi,
  pruebas: PruebaActiva[],
  opciones: { probador?: Probador; concurrencia?: number; hoy?: string } = {},
): Promise<void> {
  const hoy = opciones.hoy ?? process.env.FREVI_PRUEBAS_HOY ?? fechaHoyArgentina();
  let costo = 0;
  try {
    const probador = opciones.probador ?? probadorReal();
    await enParalelo(pruebas, opciones.concurrencia ?? 4, async (prueba) => {
      let respuesta = "";
      let juicio: Juicio;
      try {
        const pedido = armarPedido({ instrucciones: contenido.instrucciones, baseMd: contenido.baseMd, historial: [], pregunta: prueba.pregunta, hoy });
        const r = await probador.responder(pedido);
        respuesta = r.texto;
        costo += r.costoUsd;
        juicio = await probador.juzgar(prueba, respuesta);
        costo += juicio.costoUsd;
      } catch (e) {
        console.error(`[frevi] prueba ${prueba.codigo} sin resultado`, e);
        juicio = { veredicto: "revisar", nota: "No se pudo correr esta prueba (error del modelo).", costoUsd: 0 };
      }
      await conOrganizacion(organizacionId, (db) => guardarResultado(db, corridaId, prueba.id, respuesta, juicio));
    });
    await conOrganizacion(organizacionId, (db) => terminarCorrida(db, corridaId, "terminada", costo, null));
  } catch (e) {
    console.error("[frevi] la corrida de pruebas falló", e);
    await conOrganizacion(organizacionId, (db) =>
      terminarCorrida(db, corridaId, "error", costo, e instanceof Error ? e.message.slice(0, 300) : "Error desconocido."),
    ).catch(() => {});
  }
}

async function guardarResultado(db: Db, corridaId: string, pruebaId: string, respuesta: string, j: Juicio) {
  const [r] = await db`
    insert into frevi_resultados (organizacion_id, corrida_id, prueba_id, respuesta, veredicto, nota, costo_usd)
    values (frevi_org_actual(), ${corridaId}, ${pruebaId}, ${respuesta}, ${j.veredicto}, ${j.nota}, ${j.costoUsd})
    on conflict (corrida_id, prueba_id) do nothing
    returning 1`;
  if (r) await db`update frevi_corridas set hechas = hechas + 1 where id = ${corridaId} and estado = 'corriendo'`;
}

async function terminarCorrida(db: Db, corridaId: string, estado: "terminada" | "error", costoUsd: number, error: string | null) {
  const filas = await db<{ veredicto: Veredicto }[]>`select veredicto from frevi_resultados where corrida_id = ${corridaId}`;
  await db`
    update frevi_corridas
    set estado = ${estado}, terminado_el = now(), error = ${error},
        resumen = ${db.json({ ...contarVeredictos(filas), costo_usd: Math.round(costoUsd * 1e6) / 1e6 })}
    where id = ${corridaId} and estado = 'corriendo'`;
}

// ── Lectura para la pantalla y para publicar ──────────────────────────────────

function corridaDesdeFila(f: Record<string, unknown>): Corrida {
  return {
    id: f.id as string,
    estado: f.estado as Corrida["estado"],
    total: f.total as number | null,
    hechas: f.hechas as number,
    baseHash: f.base_hash as string | null,
    error: f.error as string | null,
    creadoEl: f.creado_el as Date,
    terminadoEl: f.terminado_el as Date | null,
    resumen: f.resumen as Corrida["resumen"],
  };
}

export async function ultimaCorrida(db: Db): Promise<Corrida | null> {
  await cortarVencidas(db);
  const [f] = await db`
    select id, estado, total, hechas, base_hash, error, creado_el, terminado_el, resumen
    from frevi_corridas order by creado_el desc limit 1`;
  return f ? corridaDesdeFila(f) : null;
}

async function resultadosDe(db: Db, corridaId: string): Promise<ResultadoPrueba[]> {
  return db<ResultadoPrueba[]>`
    select r.prueba_id as "pruebaId", p.codigo, r.veredicto
    from frevi_resultados r join frevi_pruebas p on p.id = r.prueba_id
    where r.corrida_id = ${corridaId}`;
}

/** La corrida con la que se compara: la de la publicación anterior o, si no hay, la terminada anterior. */
async function corridaReferencia(db: Db, distintaDe: string | null): Promise<string | null> {
  const [pub] = await db<{ corrida: string | null }[]>`
    select resultado_pruebas->>'corrida_id' as corrida from frevi_publicaciones
    where resultado_pruebas ? 'corrida_id' order by numero desc limit 1`;
  if (pub?.corrida && pub.corrida !== distintaDe) return pub.corrida;
  const [c] = await db<{ id: string }[]>`
    select id from frevi_corridas
    where estado = 'terminada' and id <> coalesce(${distintaDe}::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
    order by creado_el desc limit 1`;
  return c?.id ?? null;
}

export interface FilaResultadoCorrida {
  pruebaId: string;
  codigo: string;
  tema: string;
  pregunta: string;
  debeDecir: string;
  respuesta: string;
  veredicto: Veredicto;
  nota: string | null;
  regresion: boolean;
}

export interface VistaPruebas {
  corrida: Corrida | null;
  /** Lo aprobado cambió desde la última corrida terminada: hay que volver a correr antes de publicar. */
  desactualizada: boolean;
  resultados: FilaResultadoCorrida[];
  regresiones: string[];
  activas: number;
  inactivas: { id: string; codigo: string; pregunta: string }[];
}

/** Todo lo que muestra la pestaña Pruebas. */
export async function vistaPruebas(db: Db): Promise<VistaPruebas> {
  const corrida = await ultimaCorrida(db);
  const contenido = await contenidoActual(db, true);
  const huella = contenido ? huellaContenido(contenido.instrucciones, contenido.baseMd) : null;
  const [{ activas }] = await db<{ activas: number }[]>`select count(*)::int as activas from frevi_pruebas where activa`;
  const inactivas = await db<{ id: string; codigo: string; pregunta: string }[]>`
    select id, codigo, pregunta from frevi_pruebas where not activa order by codigo`;
  if (!corrida) return { corrida: null, desactualizada: false, resultados: [], regresiones: [], activas, inactivas };

  const filas = await db<Omit<FilaResultadoCorrida, "regresion">[]>`
    select r.prueba_id as "pruebaId", p.codigo, p.tema, p.pregunta, p.debe_decir as "debeDecir",
           r.respuesta, r.veredicto, r.nota
    from frevi_resultados r join frevi_pruebas p on p.id = r.prueba_id
    where r.corrida_id = ${corrida.id}
    order by case r.veredicto when 'falla' then 0 when 'revisar' then 1 else 2 end, p.codigo`;
  const ref = corrida.estado === "terminada" ? await corridaReferencia(db, corrida.id) : null;
  const caidas = ref
    ? regresiones(
        filas.map((f) => ({ pruebaId: f.pruebaId, codigo: f.codigo, veredicto: f.veredicto })),
        await resultadosDe(db, ref),
      )
    : [];
  return {
    corrida,
    desactualizada: corrida.estado === "terminada" && huella !== null && corrida.baseHash !== huella,
    resultados: filas.map((f) => ({ ...f, regresion: caidas.includes(f.codigo) })),
    regresiones: caidas,
    activas,
    inactivas,
  };
}

/** Lo que necesita decidirPublicacion(), leído dentro de la misma transacción que publica. */
export async function datosParaPublicar(db: Db) {
  const contenido = await contenidoActual(db, true);
  const huella = contenido ? huellaContenido(contenido.instrucciones, contenido.baseMd) : "";
  const [{ activas }] = await db<{ activas: number }[]>`select count(*)::int as activas from frevi_pruebas where activa`;
  const [f] = await db`
    select id, estado, base_hash from frevi_corridas
    where estado = 'terminada' and base_hash = ${huella}
    order by creado_el desc limit 1`;
  const corrida: CorridaParaPublicar | null = f ? { id: f.id, estado: f.estado, baseHash: f.base_hash } : null;
  const actual = corrida ? await resultadosDe(db, corrida.id) : [];
  const ref = corrida ? await corridaReferencia(db, corrida.id) : null;
  const referencia = ref ? await resultadosDe(db, ref) : [];
  return { pruebasActivas: activas, huella, corrida, actual, referencia };
}

export async function guardarResultadoPruebas(db: Db, numeroPublicacion: number, resultado: Record<string, unknown>) {
  await db`update frevi_publicaciones set resultado_pruebas = ${db.json(resultado as never)} where numero = ${numeroPublicacion}`;
}

/** Activa o desactiva una prueba (por ejemplo, una que quedó vieja). */
export async function cambiarPrueba(db: Db, pruebaId: string, activa: boolean): Promise<boolean> {
  const r = await db`update frevi_pruebas set activa = ${activa} where id = ${pruebaId} returning 1`;
  return r.length > 0;
}
