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

const LUCES = [
  [60, 40, "#facc15"], [48, 58, "#ef4444"], [72, 62, "#3b82f6"],
  [40, 84, "#facc15"], [62, 88, "#ef4444"], [84, 82, "#f472b6"],
  [32, 112, "#3b82f6"], [54, 118, "#facc15"], [78, 114, "#ef4444"], [94, 110, "#facc15"],
] as const;

// Arbolito decorado (SVG, sin imágenes externas). Las bolitas titilan con
// la animación `brillar` de globals.css.
export function ArbolNavidad({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 150" className={className} aria-hidden>
      <rect x="52" y="128" width="16" height="16" rx="2" fill="#7c4a24" />
      <path d="M60 18 L100 70 L80 70 L108 104 L86 104 L114 132 L6 132 L34 104 L12 104 L40 70 L20 70 Z" fill="#15803d" />
      <path d="M60 18 L100 70 L80 70 L108 104 L86 104 L114 132 L60 132 Z" fill="#0f6b32" opacity="0.55" />
      <path d="M36 66 Q60 78 86 64 M28 100 Q62 114 96 98 M20 128 Q60 140 104 126" stroke="#fde68a" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {LUCES.map(([cx, cy, color], i) => (
        <circle
          key={i}
          cx={cx}
          cy={cy}
          r="4.2"
          fill={color}
          className="arbol-luz"
          style={{ animationDelay: `${(i % 5) * 0.35}s` }}
        />
      ))}
      <path d="M60 2 L64.7 13.5 L77 14.3 L67.5 22.2 L70.6 34.2 L60 27.5 L49.4 34.2 L52.5 22.2 L43 14.3 L55.3 13.5 Z" fill="#facc15" stroke="#fff7d6" strokeWidth="1.5" className="arbol-estrella" />
    </svg>
  );
}

// Pantalla del 25/12: reemplaza toda la app ese día (ver app/(app)/layout.tsx).
export function PantallaNavidad({ nombre }: { nombre: string }) {
  return (
    <main className="pantalla-navidad relative flex min-h-svh items-center justify-center overflow-hidden p-6 text-white">
      <div aria-hidden className="nieve" />
      <div className="relative z-10 flex max-w-lg flex-col items-center gap-5 text-center">
        <ArbolNavidad className="h-44 w-auto drop-shadow-[0_6px_18px_rgba(250,204,21,0.35)]" />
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
