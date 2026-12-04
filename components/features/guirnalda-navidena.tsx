// Decoración navideña: del 8 de diciembre (se arma el arbolito) al 6 de
// enero (Reyes). La fecha la decide app/(app)/layout.tsx con la zona
// horaria de la organización. Es solo CSS (keyframes `titilar` en
// globals.css), sin JavaScript en el cliente, y no se puede tocar ni leer
// con lector de pantalla.

const COLORES = ["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#f97316", "#ec4899"];
const FOCOS = 36;

export function GuirnaldaNavidena() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 h-3 overflow-hidden"
    >
      {/* Cable */}
      <svg
        className="absolute inset-x-0 top-0 h-2 w-full text-emerald-800/60 dark:text-emerald-300/40"
        preserveAspectRatio="none"
        viewBox="0 0 360 8"
      >
        <path
          d={Array.from({ length: FOCOS }, (_, i) => {
            const x = i * 10;
            return `${i === 0 ? "M0 1" : ""} Q ${x + 5} 7 ${x + 10} 1`;
          }).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {/* Focos */}
      <div className="absolute inset-x-0 top-0 flex justify-around">
        {Array.from({ length: FOCOS }, (_, i) => (
          <span
            key={i}
            className="guirnalda-foco mt-[3px] block size-[7px] rounded-full"
            style={{
              backgroundColor: COLORES[i % COLORES.length],
              color: COLORES[i % COLORES.length],
              animationDelay: `${(i % 4) * 0.45}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

// ¿Corresponde decorar? Recibe el día y mes de hoy en la zona horaria de la
// organización.
export function esTemporadaNavidena(dia: number, mes: number) {
  return (mes === 12 && dia >= 8) || (mes === 1 && dia <= 6);
}

// Vista previa: /navidad-preview deja esta cookie en el navegador de quien
// la abre, y el layout muestra la decoración aunque todavía no sea 8/12.
// Solo cambia lo que ve ese navegador.
export const COOKIE_PREVIEW_NAVIDAD = "sae_preview_navidad";

// Fondo de temporada, igual para todo el equipo: reemplaza el que cada
// quien eligió en /perfil mientras dure la decoración. Un patrón suave de
// arbolitos, estrellas y copos (SVG en data:, la CSP lo permite) arriba del
// degradé. Rojo y verde suaves sobre crema (claro) o
// sobre un verde pino muy oscuro (oscuro), para que las tarjetas "glass"
// se sigan leyendo bien encima.
export const FONDO_NAVIDAD = {
  light:
    `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180' viewBox='0 0 180 180'%3E%3Cg opacity='0.16'%3E%3Cpath d='M36 22 L50 44 L43 44 L54 60 L18 60 L29 44 L22 44 Z' fill='%2315803d'/%3E%3Crect x='33' y='60' width='6' height='6' fill='%2315803d'/%3E%3Cpath d='M128 30 l3 7 7 .5-5.5 4.6 1.8 7-6.3-3.9-6.3 3.9 1.8-7-5.5-4.6 7-.5z' fill='%23ca8a04'/%3E%3Cg stroke='%23c0262d' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M120 120v24M108 132h24M111.5 123.5l17 17M128.5 123.5l-17 17'/%3E%3C/g%3E%3Ccircle cx='56' cy='140' r='3' fill='%23ca8a04'/%3E%3Ccircle cx='160' cy='86' r='2.5' fill='%23c0262d'/%3E%3Cpath d='M74 96 l2 4.5 4.5.4-3.5 3 1.1 4.5-4.1-2.5-4.1 2.5 1.1-4.5-3.5-3 4.5-.4z' fill='%2315803d'/%3E%3C/g%3E%3C/svg%3E") 0 0 / 180px 180px, ` +
    "radial-gradient(70% 60% at 100% 0%, rgba(220,38,38,0.32) 0%, transparent 65%), radial-gradient(75% 65% at 0% 100%, rgba(22,128,61,0.34) 0%, transparent 66%), radial-gradient(40% 35% at 55% 55%, rgba(234,179,8,0.12) 0%, transparent 70%), #fbf6ee",
  dark:
    `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180' viewBox='0 0 180 180'%3E%3Cg opacity='0.09'%3E%3Cpath d='M36 22 L50 44 L43 44 L54 60 L18 60 L29 44 L22 44 Z' fill='%23ffffff'/%3E%3Crect x='33' y='60' width='6' height='6' fill='%23ffffff'/%3E%3Cpath d='M128 30 l3 7 7 .5-5.5 4.6 1.8 7-6.3-3.9-6.3 3.9 1.8-7-5.5-4.6 7-.5z' fill='%23facc15'/%3E%3Cg stroke='%23ffffff' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M120 120v24M108 132h24M111.5 123.5l17 17M128.5 123.5l-17 17'/%3E%3C/g%3E%3Ccircle cx='56' cy='140' r='3' fill='%23facc15'/%3E%3Ccircle cx='160' cy='86' r='2.5' fill='%23ffffff'/%3E%3Cpath d='M74 96 l2 4.5 4.5.4-3.5 3 1.1 4.5-4.1-2.5-4.1 2.5 1.1-4.5-3.5-3 4.5-.4z' fill='%23ffffff'/%3E%3C/g%3E%3C/svg%3E") 0 0 / 180px 180px, ` +
    "radial-gradient(75% 65% at 100% 0%, rgba(220,38,38,0.38) 0%, transparent 62%), radial-gradient(80% 70% at 0% 100%, rgba(34,160,80,0.34) 0%, transparent 66%), radial-gradient(45% 40% at 55% 50%, rgba(234,179,8,0.08) 0%, transparent 70%), #07130d",
};

// Marca + nieve. La marca activa los estilos de globals.css (gorros en los
// avatares y en .gorro-navidad); la nieve es una capa fija sin clics.
export function DecoracionNavidena() {
  return (
    <>
      <span data-navidad hidden />
      <div aria-hidden className="nieve" />
    </>
  );
}

// Colores de temporada: reemplazan el color del sistema de cada persona
// (rojo para botones y acentos; el verde y el blanco van en los detalles).
export const ROJO_NAVIDAD = "#c0262d";
export const VERDE_NAVIDAD = "#15803d";

// ¿Es el 25/12? Ese día el sistema no deja entrar: muestra PantallaNavidad.
export function esDiaDeNavidad(dia: number, mes: number) {
  return mes === 12 && dia === 25;
}

// Bolas (con brillo) y lucecitas del arbolito: [x, y, color].
const BOLAS = [
  [66, 60, "#ef4444"], [96, 64, "#facc15"],
  [52, 98, "#3b82f6"], [84, 104, "#ef4444"], [112, 96, "#f472b6"],
  [40, 140, "#facc15"], [72, 146, "#a855f7"], [102, 142, "#3b82f6"], [126, 136, "#ef4444"],
] as const;
const LUCES = [
  [80, 44, "#fde68a"], [58, 78, "#fde68a"], [104, 82, "#fca5a5"], [70, 88, "#93c5fd"],
  [96, 120, "#fde68a"], [62, 124, "#fca5a5"], [112, 134, "#93c5fd"], [46, 134, "#fde68a"],
  [88, 156, "#fca5a5"], [56, 160, "#93c5fd"], [116, 158, "#fde68a"],
] as const;

// Arbolito decorado (SVG, sin imágenes externas): tres pisos con volumen,
// guirnaldas de cuentas doradas, bolas con brillo, lucecitas que titilan
// (`brillar` en globals.css), estrella con resplandor y regalos al pie.
export function ArbolNavidad({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 200" className={className} aria-hidden>
      <defs>
        <linearGradient id="arbol-verde" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#2fb565" />
          <stop offset="1" stopColor="#0c5f2e" />
        </linearGradient>
        <radialGradient id="arbol-resplandor">
          <stop offset="0" stopColor="#fde68a" stopOpacity="0.9" />
          <stop offset="1" stopColor="#fde68a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Tronco */}
      <rect x="71" y="164" width="18" height="18" rx="2" fill="#7c4a24" />

      {/* Pisos: borde de abajo festoneado; la sombra del lado derecho da volumen */}
      <path d="M80 18 L120 76 Q110 82 100 77 Q90 83 80 78 Q70 83 60 77 Q50 82 40 76 Z" fill="url(#arbol-verde)" />
      <path d="M80 48 L134 118 Q122 125 109 119 Q96 126 80 120 Q64 126 51 119 Q38 125 26 118 Z" fill="url(#arbol-verde)" />
      <path d="M80 86 L150 166 Q136 174 120 167 Q104 175 80 168 Q56 175 40 167 Q24 174 10 166 Z" fill="url(#arbol-verde)" />
      <path d="M80 18 L120 76 Q110 82 100 77 Q90 83 80 78 Z M80 48 L134 118 Q122 125 109 119 Q96 126 80 120 Z M80 86 L150 166 Q136 174 120 167 Q104 175 80 168 Z" fill="#073d1d" opacity="0.28" />

      {/* Guirnaldas de cuentas */}
      <g fill="none" stroke="#fcd34d" strokeWidth="3.4" strokeLinecap="round" strokeDasharray="0 6.5">
        <path d="M52 66 Q80 82 110 64" />
        <path d="M38 104 Q82 126 124 100" />
        <path d="M24 150 Q84 176 138 146" />
      </g>

      {/* Bolas */}
      {BOLAS.map(([cx, cy, color], i) => (
        <g key={i}>
          <circle cx={cx} cy={cy} r="5.6" fill={color} />
          <circle cx={cx - 1.8} cy={cy - 1.9} r="1.7" fill="#fff" opacity="0.75" />
        </g>
      ))}

      {/* Lucecitas */}
      {LUCES.map(([cx, cy, color], i) => (
        <circle
          key={i}
          cx={cx}
          cy={cy}
          r="2.4"
          fill={color}
          className="arbol-luz"
          style={{ animationDelay: `${(i % 6) * 0.3}s` }}
        />
      ))}

      {/* Estrella con resplandor */}
      <circle cx="80" cy="16" r="17" fill="url(#arbol-resplandor)" className="arbol-estrella" />
      <path d="M80 2 L84.4 12.4 L95.6 13.3 L87.1 20.7 L89.8 31.7 L80 25.8 L70.2 31.7 L72.9 20.7 L64.4 13.3 L75.6 12.4 Z" fill="#facc15" stroke="#fff3c4" strokeWidth="1.4" strokeLinejoin="round" />

      {/* Regalos */}
      <rect x="30" y="170" width="30" height="24" rx="2.5" fill="#dc2626" />
      <rect x="42" y="170" width="6" height="24" fill="#facc15" />
      <rect x="30" y="178" width="30" height="5" fill="#facc15" />
      <path d="M45 170 C38 162 32 166 37 170 Z M45 170 C52 162 58 166 53 170 Z" fill="#facc15" />
      <rect x="100" y="176" width="26" height="18" rx="2.5" fill="#16a34a" />
      <rect x="110.5" y="176" width="5" height="18" fill="#facc15" />
      <path d="M113 176 C107 169 102 172 106 176 Z M113 176 C119 169 124 172 120 176 Z" fill="#facc15" />
      <rect x="64" y="182" width="18" height="12" rx="2" fill="#eab308" />
      <rect x="71" y="182" width="4" height="12" fill="#dc2626" />
    </svg>
  );
}

// Pantalla del 25/12: reemplaza toda la app ese día (ver app/(app)/layout.tsx).
export function PantallaNavidad({ nombre }: { nombre: string }) {
  return (
    <main className="pantalla-navidad relative flex min-h-svh items-center justify-center overflow-hidden p-6 text-white">
      <div aria-hidden className="nieve" />
      <div className="relative z-10 flex max-w-lg flex-col items-center gap-5 text-center">
        <ArbolNavidad className="h-56 w-auto drop-shadow-[0_6px_18px_rgba(250,204,21,0.35)]" />
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          ¡Feliz Navidad, {nombre}!
        </h1>
        <p className="text-lg text-white/90">
          Hoy el sistema también descansa. Apagá la compu, disfrutá de tu
          familia y de los tuyos, y recargá energía.
        </p>
        <p className="text-white/75">
          Gracias por todo lo que hiciste este año. Nos vemos mañana. 🎄
        </p>
        <p className="mt-4 text-sm font-medium tracking-wide text-white/60 uppercase">
          Secretaría de Asuntos Estudiantiles · UTN FRVM
        </p>
      </div>
    </main>
  );
}
