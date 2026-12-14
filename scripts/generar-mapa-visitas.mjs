// Genera lib/visitas/mapa-datos.ts: límites de departamentos y provincias y
// la lista de localidades de la región de Villa María, para el mapa del
// reporte de visitas (lib/visitas/mapa-alcance.tsx).
//
// Fuente: Servicio de Normalización de Datos Geográficos de Argentina
// (Georef, datos del IGN y el INDEC) — https://datosgobar.github.io/georef-ar-api/
//
// Se corre a mano, solo si hace falta ampliar la región o actualizar los
// datos (no en el build): `node scripts/generar-mapa-visitas.mjs`.
// El mapa se dibuja como SVG desde el servidor con estos datos: no se piden
// mosaicos a ningún servicio externo (la CSP solo deja cargar imágenes del
// propio sitio).

import { writeFile } from "node:fs/promises";

// Región que cubren los datos: centro-sur y sudeste de Córdoba, con lo
// limítrofe de Santa Fe y Buenos Aires. Lo que quede afuera se lista aparte
// en el reporte ("más lejos").
export const REGION = { oeste: -65.2, este: -60.6, norte: -30.8, sur: -35.2 };

// Córdoba, Santa Fe, Buenos Aires.
const PROVINCIAS = ["14", "82", "06"];
const TOLERANCIA = 0.008; // grados, para simplificar los polígonos

async function bajar(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

function redondear(n) {
  return Math.round(n * 1000) / 1000;
}

// Douglas-Peucker sobre un anillo [lon, lat][].
function simplificar(puntos, tol) {
  if (puntos.length <= 3) return puntos;
  const [a, b] = [puntos[0], puntos[puntos.length - 1]];
  let maxD = 0;
  let idx = 0;
  for (let i = 1; i < puntos.length - 1; i++) {
    const d = distanciaASegmento(puntos[i], a, b);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD <= tol) return [a, b];
  const izq = simplificar(puntos.slice(0, idx + 1), tol);
  const der = simplificar(puntos.slice(idx), tol);
  return [...izq.slice(0, -1), ...der];
}

function distanciaASegmento(p, a, b) {
  const [x, y] = p;
  const [x1, y1] = a;
  const [x2, y2] = b;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const largo = dx * dx + dy * dy;
  let t = largo ? ((x - x1) * dx + (y - y1) * dy) / largo : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

function anillos(geometria) {
  if (geometria.type === "Polygon") return geometria.coordinates;
  if (geometria.type === "MultiPolygon") return geometria.coordinates.flat();
  return [];
}

function caja(anillo) {
  let [oeste, este, norte, sur] = [Infinity, -Infinity, -Infinity, Infinity];
  for (const [lon, lat] of anillo) {
    oeste = Math.min(oeste, lon);
    este = Math.max(este, lon);
    norte = Math.max(norte, lat);
    sur = Math.min(sur, lat);
  }
  return { oeste, este, norte, sur };
}

function tocaRegion(c) {
  return !(
    c.este < REGION.oeste ||
    c.oeste > REGION.este ||
    c.sur > REGION.norte ||
    c.norte < REGION.sur
  );
}

// Anillos simplificados que tocan la región, como texto de path en lon/lat.
function trazos(geometria) {
  return anillos(geometria)
    .filter((a) => tocaRegion(caja(a)))
    .map((a) => simplificar(a, TOLERANCIA).map(([lon, lat]) => [redondear(lon), redondear(lat)]))
    .filter((a) => a.length >= 4);
}

const [deptos, provincias, ...locs] = await Promise.all([
  bajar("https://infra.datos.gob.ar/georef/departamentos.geojson"),
  bajar("https://infra.datos.gob.ar/georef/provincias.geojson"),
  ...PROVINCIAS.map((p) =>
    bajar(
      `https://apis.datos.gob.ar/georef/api/localidades?provincia=${p}&max=5000&campos=nombre,categoria,centroide,departamento.id,departamento.nombre,provincia.id`,
    ),
  ),
]);

const departamentos = deptos.features
  .filter((f) => PROVINCIAS.includes(f.properties.provincia.id))
  .map((f) => ({
    id: f.properties.id,
    nombre: f.properties.nombre,
    provincia: f.properties.provincia.id,
    anillos: trazos(f.geometry),
  }))
  .filter((d) => d.anillos.length > 0)
  .sort((a, b) => a.id.localeCompare(b.id));

const limitesProvincia = provincias.features
  .filter((f) => PROVINCIAS.includes(f.properties.id))
  .map((f) => ({ id: f.properties.id, anillos: trazos(f.geometry) }))
  .filter((p) => p.anillos.length > 0);

const localidades = locs
  .flatMap((r) => r.localidades)
  // "Entidad" son barrios dentro de una ciudad (ej. La Floresta en Córdoba).
  .filter((l) => l.categoria !== "Entidad")
  .filter(
    (l) =>
      l.centroide.lon >= REGION.oeste &&
      l.centroide.lon <= REGION.este &&
      l.centroide.lat <= REGION.norte &&
      l.centroide.lat >= REGION.sur,
  )
  .map((l) => [
    l.nombre,
    l.departamento.id,
    redondear(l.centroide.lon),
    redondear(l.centroide.lat),
  ])
  .sort((a, b) => a[0].localeCompare(b[0], "es"));

// Nombre de departamento por id (incluye los que no tocan la región, para las
// localidades que caen cerca del borde).
const nombresDepto = Object.fromEntries(
  deptos.features
    .filter((f) => PROVINCIAS.includes(f.properties.provincia.id))
    .map((f) => [f.properties.id, f.properties.nombre]),
);

const ts = `// ARCHIVO GENERADO por scripts/generar-mapa-visitas.mjs — no editar a mano.
// Fuente: Georef Argentina (IGN / INDEC), https://datosgobar.github.io/georef-ar-api/

export const REGION = ${JSON.stringify(REGION)};

// Id de provincia (INDEC): 14 Córdoba, 82 Santa Fe, 06 Buenos Aires.
export const PROVINCIA_NOMBRE: Record<string, string> = { "14": "Córdoba", "82": "Santa Fe", "06": "Buenos Aires" };

export const NOMBRE_DEPARTAMENTO: Record<string, string> = ${JSON.stringify(nombresDepto)};

// [lon, lat][] por anillo.
export const DEPARTAMENTOS: { id: string; nombre: string; provincia: string; anillos: [number, number][][] }[] = ${JSON.stringify(departamentos)};

export const LIMITES_PROVINCIA: { id: string; anillos: [number, number][][] }[] = ${JSON.stringify(limitesProvincia)};

// [nombre, id de departamento (los 2 primeros dígitos son la provincia), lon, lat]
export const LOCALIDADES: [string, string, number, number][] = ${JSON.stringify(localidades)};
`;

await writeFile(new URL("../lib/visitas/mapa-datos.ts", import.meta.url), ts);
console.log(
  `${departamentos.length} departamentos, ${limitesProvincia.length} provincias, ${localidades.length} localidades`,
);
