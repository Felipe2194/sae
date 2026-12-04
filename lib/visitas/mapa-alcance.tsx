import {
  DEPARTAMENTOS,
  LIMITES_PROVINCIA,
  LOCALIDADES,
  NOMBRE_DEPARTAMENTO,
  PROVINCIA_NOMBRE,
} from "./mapa-datos";

// Mapa de alcance de las visitas: departamento General San Martín (el de
// Villa María) y la región alrededor, con las localidades a las que se
// llegó. Es un SVG armado en el servidor con los límites del IGN (ver
// scripts/generar-mapa-visitas.mjs): sin mosaicos de mapas externos (la
// CSP no deja cargar imágenes de otros sitios) y se imprime bien en el PDF.

export const DEPTO_SEDE = "14042"; // General San Martín (Córdoba)
const SEDE = { nombre: "Villa María", lon: -63.248, lat: -32.414 };
const KM_POR_GRADO = 111.32;

const PROVINCIA_ID: Record<string, string> = {
  córdoba: "14",
  cordoba: "14",
  "santa fe": "82",
  "buenos aires": "06",
};

export type LocalidadUbicada = {
  nombre: string;
  departamentoId: string;
  departamento: string;
  provincia: string;
  lon: number;
  lat: number;
  km: number; // en línea recta desde Villa María
};

export function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[.,;:()'"]/g, " ")
    .replace(/\bgral\b/g, "general")
    .replace(/\bpte\b/g, "presidente")
    .replace(/^(zona|ciudad de|localidad de|loc)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const INDICE = new Map<string, (typeof LOCALIDADES)[number][]>();
for (const l of LOCALIDADES) {
  const clave = normalizar(l[0]);
  INDICE.set(clave, [...(INDICE.get(clave) ?? []), l]);
}

export function distanciaKm(lon1: number, lat1: number, lon2: number, lat2: number) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

// Busca una localidad por nombre (como la cargó el equipo en el colegio).
// Si hay varias con el mismo nombre gana la de la provincia del colegio,
// después la de Córdoba y si no la más cercana a Villa María.
export function ubicarLocalidad(
  ciudad: string,
  provincia?: string | null,
): LocalidadUbicada | null {
  const candidatas = INDICE.get(normalizar(ciudad));
  if (!candidatas?.length) return null;
  const prov = provincia ? PROVINCIA_ID[normalizar(provincia)] : undefined;
  const km = (l: (typeof LOCALIDADES)[number]) => distanciaKm(SEDE.lon, SEDE.lat, l[2], l[3]);
  const elegida = [...candidatas].sort((a, b) => {
    const pa = a[1].slice(0, 2);
    const pb = b[1].slice(0, 2);
    if (prov && (pa === prov) !== (pb === prov)) return pa === prov ? -1 : 1;
    if ((pa === "14") !== (pb === "14")) return pa === "14" ? -1 : 1;
    return km(a) - km(b);
  })[0];
  return {
    nombre: elegida[0],
    departamentoId: elegida[1],
    departamento: NOMBRE_DEPARTAMENTO[elegida[1]] ?? "—",
    provincia: PROVINCIA_NOMBRE[elegida[1].slice(0, 2)] ?? "—",
    lon: elegida[2],
    lat: elegida[3],
    km: Math.round(km(elegida)),
  };
}

export const LOCALIDADES_DEPTO_SEDE = LOCALIDADES.filter((l) => l[1] === DEPTO_SEDE).map(
  (l) => l[0],
);

// ── Render ──────────────────────────────────────────────────────────────────

// viajes: fuimos nosotros (visita al colegio, feria/expo). nosVisitaron: el
// colegio vino a la facultad. Se dibujan distinto para no mezclarlos.
export type PuntoMapa = {
  localidad: LocalidadUbicada;
  viajes: number;
  nosVisitaron: number;
  alumnos: number;
};

const AZUL = "#2563eb";

const ANCHO = 800;
const NARANJA = "#E05B22";

function cajaDepto(id: string) {
  const d = DEPARTAMENTOS.find((x) => x.id === id);
  let [oeste, este, norte, sur] = [Infinity, -Infinity, -Infinity, Infinity];
  for (const anillo of d?.anillos ?? []) {
    for (const [lon, lat] of anillo) {
      oeste = Math.min(oeste, lon);
      este = Math.max(este, lon);
      norte = Math.max(norte, lat);
      sur = Math.min(sur, lat);
    }
  }
  return { oeste, este, norte, sur };
}

function centroAnillo(anillo: [number, number][]) {
  // Promedio de vértices: alcanza para ubicar la etiqueta del departamento.
  let x = 0;
  let y = 0;
  for (const [lon, lat] of anillo) {
    x += lon;
    y += lat;
  }
  return [x / anillo.length, y / anillo.length] as const;
}

export function MapaAlcance({ puntos }: { puntos: PuntoMapa[] }) {
  // Encuadre: el departamento de la sede siempre, más todo lo visitado.
  const c = cajaDepto(DEPTO_SEDE);
  for (const p of puntos) {
    c.oeste = Math.min(c.oeste, p.localidad.lon);
    c.este = Math.max(c.este, p.localidad.lon);
    c.norte = Math.max(c.norte, p.localidad.lat);
    c.sur = Math.min(c.sur, p.localidad.lat);
  }
  const margen = 0.22;
  c.oeste -= margen;
  c.este += margen;
  c.norte += margen;
  c.sur -= margen;

  const cosLat = Math.cos((((c.norte + c.sur) / 2) * Math.PI) / 180);
  // Que no quede ni muy alto ni muy chato para una hoja A4.
  let anchoGrados = (c.este - c.oeste) * cosLat;
  let altoGrados = c.norte - c.sur;
  if (altoGrados / anchoGrados > 1.15) {
    const extra = (altoGrados / 1.15 - anchoGrados) / cosLat / 2;
    c.oeste -= extra;
    c.este += extra;
    anchoGrados = (c.este - c.oeste) * cosLat;
  } else if (altoGrados / anchoGrados < 0.6) {
    const extra = (anchoGrados * 0.6 - altoGrados) / 2;
    c.norte += extra;
    c.sur -= extra;
    altoGrados = c.norte - c.sur;
  }
  const escala = ANCHO / anchoGrados; // px por grado de latitud
  const ALTO = Math.round(altoGrados * escala);

  const x = (lon: number) => (lon - c.oeste) * cosLat * escala;
  const y = (lat: number) => (c.norte - lat) * escala;
  const camino = (anillos: [number, number][][]) =>
    anillos
      .map((a) => `M${a.map(([lon, lat]) => `${x(lon).toFixed(1)},${y(lat).toFixed(1)}`).join("L")}Z`)
      .join("");

  const deptosAlcanzados = new Set(puntos.map((p) => p.localidad.departamentoId));
  const maxAlumnos = Math.max(1, ...puntos.map((p) => p.alumnos));
  const visitas = (p: PuntoMapa) => p.viajes + p.nosVisitaron;
  const maxVisitas = Math.max(1, ...puntos.map(visitas));
  // El tamaño sigue a los alumnos si hay cargados; si no, a las visitas.
  const hayAlumnos = puntos.some((p) => p.alumnos > 0);
  const radio = (p: PuntoMapa) =>
    5 + 11 * Math.sqrt(hayAlumnos ? p.alumnos / maxAlumnos : visitas(p) / maxVisitas);

  const visitadasSede = new Set(
    puntos.filter((p) => p.localidad.departamentoId === DEPTO_SEDE).map((p) => p.localidad.nombre),
  );
  const pendientesSede = LOCALIDADES.filter(
    (l) => l[1] === DEPTO_SEDE && !visitadasSede.has(l[0]) && l[0] !== SEDE.nombre,
  );

  const sx = x(SEDE.lon);
  const sy = y(SEDE.lat);
  const pxPorKm = escala / KM_POR_GRADO;
  const anillosKm = [50, 100, 150, 200].filter((km) => km * pxPorKm < Math.max(ANCHO, ALTO));
  const escalaKm = 50;

  // ── Etiquetas sin pisarse ──
  // Se ubican en orden de importancia (sede, visitadas de mayor a menor,
  // localidades pendientes, departamentos): cada una prueba a la derecha, a
  // la izquierda, abajo y arriba de su punto y se queda con el primer lugar
  // libre dentro del mapa. Las pendientes y los departamentos que no entran
  // se omiten; las visitadas siempre se muestran.
  type Caja = [number, number, number, number];
  const ocupado: Caja[] = [];
  const choca = (c: Caja) =>
    c[0] < 2 ||
    c[2] > ANCHO - 2 ||
    c[1] < 2 ||
    c[3] > ALTO - 2 ||
    ocupado.some((o) => c[0] < o[2] && c[2] > o[0] && c[1] < o[3] && c[3] > o[1]);
  const anchoTexto = (texto: string, tam: number) => texto.length * tam * 0.58;

  type Etiqueta = { x: number; y: number; anchor: "start" | "end" | "middle" };
  function ubicar(
    px: number,
    py: number,
    r: number,
    texto: string,
    tam: number,
    obligatoria: boolean,
  ): Etiqueta | null {
    const w = anchoTexto(texto, tam);
    const h = tam + 2;
    const opciones: [Etiqueta, Caja][] = [
      [{ x: px + r + 3, y: py + tam * 0.35, anchor: "start" }, [px + r + 2, py - h / 2, px + r + 4 + w, py + h / 2]],
      [{ x: px - r - 3, y: py + tam * 0.35, anchor: "end" }, [px - r - 4 - w, py - h / 2, px - r - 2, py + h / 2]],
      [{ x: px, y: py + r + tam, anchor: "middle" }, [px - w / 2, py + r + 1, px + w / 2, py + r + 1 + h]],
      [{ x: px, y: py - r - 4, anchor: "middle" }, [px - w / 2, py - r - 2 - h, px + w / 2, py - r - 2]],
    ];
    const libre = opciones.find(([, c]) => !choca(c));
    const elegida = libre ?? (obligatoria ? opciones.find(([, c]) => c[0] >= 2 && c[2] <= ANCHO - 2) ?? opciones[0] : null);
    if (!elegida) return null;
    ocupado.push(elegida[1]);
    return elegida[0];
  }

  // Los círculos visitados también son obstáculos para los textos.
  const ordenados = [...puntos].sort((a, b) => radio(b) - radio(a));
  for (const p of ordenados) {
    const px = x(p.localidad.lon);
    const py = y(p.localidad.lat);
    const rr = radio(p);
    ocupado.push([px - rr, py - rr, px + rr, py + rr]);
  }
  // La sede (estrella): su etiqueta va primero, antes que las localidades.
  ocupado.push([sx - 10, sy - 10, sx + 10, sy + 10]);
  const etiquetaSede = ubicar(sx, sy, 9, "UTN FRVM", 11.5, true)!;
  const etiquetasVisitadas = ordenados.map((p) =>
    ubicar(
      x(p.localidad.lon),
      y(p.localidad.lat),
      radio(p),
      `${p.localidad.nombre} (${visitas(p)})`,
      11.5,
      true,
    )!,
  );
  const etiquetasPendientes = pendientesSede.map(([nombre, , lon, lat]) =>
    ubicar(x(lon), y(lat), 2.5, nombre, 9.5, false),
  );
  // Nombre del departamento de la sede: debajo de su punta sur, donde no
  // hay localidades; el resto, en su centro si queda lugar.
  const cajaSede = cajaDepto(DEPTO_SEDE);
  const etiquetasDepto = DEPARTAMENTOS.map((d) => {
    const tam = d.id === DEPTO_SEDE ? 11 : 10;
    const texto = d.nombre.toUpperCase();
    let px: number;
    let py: number;
    if (d.id === DEPTO_SEDE) {
      px = x((cajaSede.oeste + cajaSede.este) / 2);
      py = y(cajaSede.sur) + 16;
    } else {
      const mayor = [...d.anillos].sort((a, b) => b.length - a.length)[0];
      if (!mayor) return null;
      [px, py] = (([lon, lat]) => [x(lon), y(lat)])(centroAnillo(mayor));
    }
    const w = anchoTexto(texto, tam) + texto.length * 0.6;
    const caja: Caja = [px - w / 2, py - tam, px + w / 2, py + 2];
    if (choca(caja)) return null;
    ocupado.push(caja);
    return { x: px, y: py };
  });

  return (
    <svg
      viewBox={`0 0 ${ANCHO} ${ALTO}`}
      className="h-auto w-full"
      role="img"
      aria-label="Mapa de las localidades visitadas alrededor de Villa María"
      fontFamily="inherit"
    >
      <rect width={ANCHO} height={ALTO} fill="#f8fafc" />

      {/* Departamentos */}
      {DEPARTAMENTOS.map((d) => (
        <path
          key={d.id}
          d={camino(d.anillos)}
          fill={
            d.id === DEPTO_SEDE ? "#fed7aa" : deptosAlcanzados.has(d.id) ? "#ffedd5" : "#ffffff"
          }
          stroke="#cbd5e1"
          strokeWidth={0.8}
        />
      ))}
      {/* Provincias */}
      {LIMITES_PROVINCIA.map((p) => (
        <path
          key={p.id}
          d={camino(p.anillos)}
          fill="none"
          stroke="#64748b"
          strokeWidth={1.4}
          strokeDasharray="6 3"
        />
      ))}
      {/* Departamento de la sede, remarcado */}
      <path
        d={camino(DEPARTAMENTOS.find((d) => d.id === DEPTO_SEDE)?.anillos ?? [])}
        fill="none"
        stroke={NARANJA}
        strokeWidth={2}
      />

      {/* Distancias desde Villa María */}
      {anillosKm.map((km) => (
        <g key={km}>
          <circle
            cx={sx}
            cy={sy}
            r={km * pxPorKm}
            fill="none"
            stroke="#94a3b8"
            strokeWidth={0.7}
            strokeDasharray="2 4"
          />
          <text
            x={sx + km * pxPorKm * Math.SQRT1_2 + 3}
            y={sy - km * pxPorKm * Math.SQRT1_2 - 3}
            fontSize={10}
            fill="#64748b"
          >
            {km} km
          </text>
        </g>
      ))}

      {/* Nombres de departamento */}
      {DEPARTAMENTOS.map((d, i) => {
        const e = etiquetasDepto[i];
        if (!e) return null;
        return (
          <text
            key={d.id}
            x={e.x}
            y={e.y}
            textAnchor="middle"
            fontSize={d.id === DEPTO_SEDE ? 11 : 10}
            fontWeight={d.id === DEPTO_SEDE ? 700 : 500}
            letterSpacing={0.6}
            fill={d.id === DEPTO_SEDE ? "#c2410c" : "#94a3b8"}
          >
            {d.nombre.toUpperCase()}
          </text>
        );
      })}

      {/* Localidades del departamento a las que todavía no se llegó */}
      {pendientesSede.map(([nombre, , lon, lat], i) => {
        const e = etiquetasPendientes[i];
        return (
          <g key={nombre}>
            <circle cx={x(lon)} cy={y(lat)} r={2.5} fill="#94a3b8" />
            {e && (
              <text x={e.x} y={e.y} textAnchor={e.anchor} fontSize={9.5} fill="#64748b">
                {nombre}
              </text>
            )}
          </g>
        );
      })}

      {/* Localidades visitadas: el tamaño sigue a los alumnos (o visitas) */}
      {ordenados.map((p, i) => {
          const px = x(p.localidad.lon);
          const py = y(p.localidad.lat);
          const r = radio(p);
          const fuimos = p.viajes > 0;
          const e = etiquetasVisitadas[i];
          return (
            <g key={`${p.localidad.departamentoId}-${p.localidad.nombre}`}>
              <circle
                cx={px}
                cy={py}
                r={r}
                fill={fuimos ? NARANJA : AZUL}
                fillOpacity={fuimos ? 0.7 : 0.18}
                stroke={fuimos ? "#ffffff" : AZUL}
                strokeWidth={1.5}
              />
              <text
                x={e.x}
                y={e.y}
                textAnchor={e.anchor}
                fontSize={11.5}
                fontWeight={600}
                fill="#1f2937"
                stroke="#ffffff"
                strokeWidth={3}
                paintOrder="stroke"
              >
                {p.localidad.nombre}
                <tspan fontWeight={400} fill="#6b7280">
                  {" "}
                  ({visitas(p)})
                </tspan>
              </text>
            </g>
          );
        })}

      {/* Sede */}
      <g>
        <path
          d={`M${sx},${sy - 9} L${sx + 2.6},${sy - 2.8} L${sx + 8.6},${sy - 2.8} L${sx + 3.8},${sy + 1.2} L${sx + 5.6},${sy + 7.6} L${sx},${sy + 3.8} L${sx - 5.6},${sy + 7.6} L${sx - 3.8},${sy + 1.2} L${sx - 8.6},${sy - 2.8} L${sx - 2.6},${sy - 2.8}Z`}
          fill="#1f2937"
          stroke="#ffffff"
          strokeWidth={1.2}
        />
        <text
          x={etiquetaSede.x}
          y={etiquetaSede.y}
          textAnchor={etiquetaSede.anchor}
          fontSize={11.5}
          fontWeight={700}
          fill="#1f2937"
          stroke="#ffffff"
          strokeWidth={3}
          paintOrder="stroke"
        >
          UTN FRVM
        </text>
      </g>

      {/* Escala */}
      <g transform={`translate(16 ${ALTO - 18})`}>
        <rect x={-6} y={-16} width={escalaKm * pxPorKm + 12} height={26} fill="#ffffff" fillOpacity={0.85} rx={4} />
        <line x1={0} y1={0} x2={escalaKm * pxPorKm} y2={0} stroke="#334155" strokeWidth={2} />
        <line x1={0} y1={-4} x2={0} y2={4} stroke="#334155" strokeWidth={2} />
        <line x1={escalaKm * pxPorKm} y1={-4} x2={escalaKm * pxPorKm} y2={4} stroke="#334155" strokeWidth={2} />
        <text x={(escalaKm * pxPorKm) / 2} y={-6} textAnchor="middle" fontSize={10} fill="#334155">
          {escalaKm} km
        </text>
      </g>
    </svg>
  );
}
