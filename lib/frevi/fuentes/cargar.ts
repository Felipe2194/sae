// Guarda lo que traen los módulos: cada fuente nueva queda registrada en
// frevi_fuentes (sin repetir) y, si trae texto, se arma una ficha en
// BORRADOR con su emisor y alcance. La SAE la revisa y la aprueba; hasta
// entonces Frevi no la usa (ni en esta facultad ni en las demás).
//
// Recibe `db` de conOrganizacion(): la organización (y con ella la facultad)
// la fija esa transacción, como en el resto de lib/frevi/repo.ts.

import type { Db } from "../repo";
import type { FacultadIndice } from "../facultad";
import { slugDeFuente, type FuenteCandidata, type Modulo } from "./modulos";

/** Índice de nombres de facultades (para etiquetar resoluciones de rectorado). */
export async function indiceFacultades(db: Db): Promise<FacultadIndice[]> {
  return db<FacultadIndice[]>`
    select codigo, nombre, siglas, alias from frevi_facultades where activa order by codigo`;
}

/** Fecha de la última fuente guardada de ese módulo (para traer solo lo nuevo). */
export async function ultimaFecha(db: Db, modulo: Modulo["tipo"]): Promise<string | null> {
  const [f] = await db<{ fecha: string | null }[]>`
    select to_char(max(fecha), 'YYYY-MM-DD') as fecha from frevi_fuentes where modulo = ${modulo}`;
  return f?.fecha ?? null;
}

export interface ResultadoCarga {
  nuevas: number;
  repetidas: number;
  borradores: string[];
}

export async function guardarFuentes(db: Db, candidatas: FuenteCandidata[]): Promise<ResultadoCarga> {
  const r: ResultadoCarga = { nuevas: 0, repetidas: 0, borradores: [] };
  for (const c of candidatas) {
    const [fuente] = await db<{ id: string }[]>`
      insert into frevi_fuentes
        (organizacion_id, modulo, emisor, alcance, referencia, titulo, fecha, url, contenido)
      values (frevi_org_actual(), ${c.modulo}, ${c.emisor}, ${c.alcance}, ${c.referencia}, ${c.titulo},
              ${c.fecha ?? null}, ${c.url ?? null}, ${c.contenido ?? null})
      on conflict (organizacion_id, modulo, referencia) do nothing
      returning id`;
    if (!fuente) {
      r.repetidas++;
      continue;
    }
    r.nuevas++;
    if (!c.contenido?.trim()) continue;

    const slug = slugDeFuente(c.modulo, c.referencia);
    const tema = c.emisor === "rectorado" ? "resoluciones-rectorado" : "resoluciones";
    const [doc] = await db<{ id: string }[]>`
      insert into frevi_documentos (organizacion_id, slug, titulo, tema, estado, emisor, alcance, fuente_id)
      values (frevi_org_actual(), ${slug}, ${c.titulo}, ${tema}, 'borrador', ${c.emisor}, ${c.alcance}, ${fuente.id})
      on conflict (organizacion_id, slug) do nothing
      returning id`;
    if (!doc) continue; // ya hay una ficha con ese nombre: la SAE decide si unirlas
    await db`
      insert into frevi_documento_versiones
        (organizacion_id, documento_id, numero, contenido_md, fuentes, relevado_el, estado, nota)
      values (frevi_org_actual(), ${doc.id}, 1, ${c.contenido}, ${c.url ? [c.url] : []},
              current_date, 'propuesta', ${`Cargado por el módulo ${c.modulo}: ${c.referencia}`})`;
    await db`update frevi_fuentes set estado = 'en_borrador' where id = ${fuente.id}`;
    r.borradores.push(slug);
  }
  return r;
}

/** Corre un módulo automático: trae lo nuevo desde la última fecha guardada y lo deja en borrador. */
export async function correrModulo(db: Db, modulo: Modulo): Promise<ResultadoCarga> {
  if (!modulo.traerNuevas) throw new Error(`El módulo ${modulo.tipo} no lee solo: se carga ${modulo.comoSeCarga}`);
  const desde = await ultimaFecha(db, modulo.tipo);
  return guardarFuentes(db, await modulo.traerNuevas(desde));
}
