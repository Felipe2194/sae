// Reglas de la asistencia a actividades de becas (migración 064). Funciones
// puras, sin "use client" ni "use server": las usan la página pública, las
// server actions y los tests.

// Palabras fáciles de decir en voz alta y de escribir sin tildes ni eñes.
const PALABRAS = [
  "TIGRE", "PUMA", "MATE", "LUNA", "SOL", "RIO", "NUBE", "LIBRO", "TREN", "PIANO",
  "BARCO", "FARO", "LIMON", "PERA", "UVA", "TORTA", "GATO", "PERRO", "LORO", "OSO",
  "ZORRO", "CABRA", "VACA", "PATO", "MONTE", "LAGO", "PLAYA", "ROCA", "HOJA", "ARBOL",
  "FLOR", "CAMPO", "PUENTE", "TORRE", "RELOJ", "MAPA", "LAPIZ", "CAJA", "VELA", "LLAVE",
] as const;

// Código vigente con un número de 3 cifras: ~36.000 combinaciones. Adivinarlo
// no alcanza solo: además hay que tener un DNI del padrón y estar en el lugar.
export function generarCodigo(azar: () => number = Math.random): string {
  const palabra = PALABRAS[Math.floor(azar() * PALABRAS.length)];
  const numero = 100 + Math.floor(azar() * 900);
  return `${palabra}${numero}`;
}

// Como se guarda y se compara: mayúsculas, sin espacios, guiones ni tildes.
// "tigre 482", "Tigre-482" y "TIGRE482" son el mismo código.
export function normalizarCodigo(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

// Para mostrarlo grande y dictarlo: "TIGRE482" → "TIGRE 482".
export function formatearCodigo(codigo: string): string {
  return codigo.replace(/^([A-Z]+)(\d+)$/, "$1 $2");
}

// Distancia en metros entre dos puntos (fórmula del haversine).
export function distanciaMetros(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Cuánto se le perdona al GPS de quien se registra: se descuenta su margen
// de error informado, pero con tope, para que un celular que dice "estoy por
// acá, ±3 km" no entre desde su casa.
export const TOLERANCIA_MAX_M = 100;

export function dentroDelRadio(distancia: number, precision: number | null, radio: number): boolean {
  const margen = Math.min(Math.max(precision ?? 0, 0), TOLERANCIA_MAX_M);
  return distancia - margen <= radio;
}

export function coordenadasValidas(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

export const DURACIONES_MIN = [3, 5, 10, 15] as const;

export type MotivoRechazo = "lejos" | "sin_ubicacion" | "otro_celular" | "no_padron";

export const LABEL_MOTIVO: Record<MotivoRechazo, string> = {
  lejos: "Fuera del lugar",
  sin_ubicacion: "Sin ubicación",
  otro_celular: "Celular ya usado por otra persona",
  no_padron: "DNI fuera del padrón",
};

export type Actividad = {
  id: string;
  nombre: string;
  fecha: string;
  lugar: string | null;
  notas: string | null;
  radio_m: number;
  presentes: number;
};

export type AsistenciaFila = {
  estudiante_id: string;
  apellido: string;
  nombre: string;
  dni: string;
  modo: "codigo" | "manual";
  registrada_ms: number;
  distancia_m: number | null;
  marcada_por_nombre: string | null;
};

export type RechazoFila = {
  id: string;
  dni: string;
  estudiante: string | null;
  motivo: MotivoRechazo;
  distancia_m: number | null;
  precision_m: number | null;
  creado_ms: number;
};
