import { ArbolNavidad } from "./guirnalda-navidena";

// Pantalla del 25/12: ese día no se trabaja y reemplaza toda la app (ver
// app/(app)/layout.tsx). Fondo con un mosaico de las fotos del año del equipo
// bajo un velo verde con luces doradas; arriba el saludo (guirnaldas, copos,
// regalos y nieve en SVG propio) y abajo un collage tipo polaroid.

function Copo({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 40 40" className={`absolute text-amber-200/70 ${className}`} aria-hidden>
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M20 3v34M5.3 11.5l29.4 17M5.3 28.5l29.4-17" />
        <path d="M15 6l5 5 5-5M15 34l5-5 5 5M6 17.5l6.8-1.8L11 9M34 22.5l-6.8 1.8L29 31M6 22.5l6.8 1.8L11 31M34 17.5l-6.8-1.8L29 9" />
      </g>
    </svg>
  );
}

// Cable con focos que cuelga desde una esquina.
function Guirnalda({ lado }: { lado: "izquierda" | "derecha" }) {
  const focos = [
    [24, 30], [78, 46], [134, 56], [190, 58], [246, 50], [300, 34],
  ];
  return (
    <svg
      viewBox="0 0 330 90"
      className={`absolute top-0 w-[46vw] max-w-[520px] min-w-[220px] ${
        lado === "izquierda" ? "left-0" : "right-0 -scale-x-100"
      }`}
      aria-hidden
    >
      <path d="M0 18 Q160 90 330 6" stroke="#a16207" strokeWidth="2" fill="none" opacity="0.8" />
      {focos.map(([x, y], i) => (
        <g key={i} className="arbol-luz" style={{ animationDelay: `${i * 0.4}s` }}>
          <circle cx={x} cy={y + 9} r="14" fill="#fde68a" opacity="0.18" />
          <rect x={x - 3} y={y - 3} width="6" height="6" rx="1" fill="#78350f" />
          <ellipse cx={x} cy={y + 9} rx="5.5" ry="7.5" fill="#fef3c7" />
        </g>
      ))}
    </svg>
  );
}

function Regalo({
  x,
  y,
  ancho,
  alto,
  caja,
  cinta,
}: {
  x: number;
  y: number;
  ancho: number;
  alto: number;
  caja: string;
  cinta: string;
}) {
  const cx = x + ancho / 2;
  return (
    <g>
      <rect x={x} y={y} width={ancho} height={alto} rx="3" fill={caja} />
      <rect x={x - 3} y={y} width={ancho + 6} height={alto * 0.22} rx="2" fill={caja} />
      <rect x={cx} y={y} width={ancho / 2} height={alto} fill="#000" opacity="0.12" />
      <rect x={cx - ancho * 0.07} y={y} width={ancho * 0.14} height={alto} fill={cinta} />
      <rect x={x - 3} y={y + alto * 0.08} width={ancho + 6} height={alto * 0.08} fill={cinta} />
      <path
        d={`M${cx} ${y} C${cx - ancho * 0.35} ${y - alto * 0.45} ${cx - ancho * 0.45} ${y - alto * 0.05} ${cx} ${y} Z M${cx} ${y} C${cx + ancho * 0.35} ${y - alto * 0.45} ${cx + ancho * 0.45} ${y - alto * 0.05} ${cx} ${y} Z`}
        fill="none"
        stroke={cinta}
        strokeWidth={Math.max(3, ancho * 0.05)}
      />
    </g>
  );
}

function Rama({ x, y, rotar, largo }: { x: number; y: number; rotar: number; largo: number }) {
  const agujas = Array.from({ length: 11 }, (_, i) => i * (largo / 11));
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotar})`}>
      <path d={`M0 0 L${largo} 0`} stroke="#3f2a14" strokeWidth="3" />
      {agujas.map((d) => (
        <g key={d}>
          <path d={`M${d} 0 l14 -12`} stroke="#166534" strokeWidth="3.4" strokeLinecap="round" />
          <path d={`M${d} 0 l14 12`} stroke="#15803d" strokeWidth="3.4" strokeLinecap="round" />
        </g>
      ))}
      <circle cx={largo * 0.6} cy="6" r="4.5" fill="#dc2626" />
      <circle cx={largo * 0.6 + 8} cy="9" r="4" fill="#b91c1c" />
    </g>
  );
}

// Regalos con ramas de pino en una esquina de abajo.
function Esquina({ lado }: { lado: "izquierda" | "derecha" }) {
  return (
    <svg
      viewBox="0 0 360 240"
      className={`absolute bottom-0 w-[38vw] max-w-[440px] min-w-[170px] ${
        lado === "izquierda" ? "left-0" : "right-0 -scale-x-100"
      }`}
      aria-hidden
    >
      <Rama x={-10} y={120} rotar={-35} largo={170} />
      <Rama x={-20} y={200} rotar={-12} largo={200} />
      <Regalo x={22} y={110} ancho={128} alto={110} caja="#c81e2b" cinta="#e8b23a" />
      <Regalo x={130} y={160} ancho={104} alto={74} caja="#166534" cinta="#e8b23a" />
      <Regalo x={232} y={196} ancho={58} alto={40} caja="#f5ecd7" cinta="#c81e2b" />
    </svg>
  );
}

function SimboloUtn({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g stroke="currentColor" strokeWidth="11" fill="none">
        <path d="M20 8 A30 30 0 0 0 80 8" />
        <path d="M20 92 A30 30 0 0 1 80 92" />
        <path d="M50 8 V92 M8 50 H92" />
      </g>
    </svg>
  );
}

// Fotos del año (public/navidad/NN.jpg, comprimidas a 720px).
const FOTOS = Array.from({ length: 29 }, (_, i) => `/navidad/${String(i + 1).padStart(2, "0")}.jpg`);
// Orden mezclado para el collage, así no quedan seguidas las de un mismo día.
const ORDEN_COLLAGE = [2, 5, 20, 8, 15, 28, 4, 13, 22, 1, 17, 9, 25, 6, 11, 27, 19, 3, 24, 14, 7, 21, 10, 26, 16, 0, 23, 12, 18];

// Fondo: mosaico con todas las fotos, fijo, debajo de un velo verde con
// luces doradas (.pantalla-navidad-velo en globals.css).
function FondoFotos() {
  const mosaico = [...FOTOS, ...FOTOS.slice().reverse()];
  return (
    <div aria-hidden className="fixed inset-0 z-0 overflow-hidden">
      <div className="grid -rotate-3 scale-110 grid-cols-4 gap-1 sm:grid-cols-6 lg:grid-cols-8">
        {mosaico.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} src={src} alt="" className="aspect-square w-full object-cover" />
        ))}
      </div>
      <div className="pantalla-navidad-velo absolute inset-0" />
    </div>
  );
}

function Collage() {
  return (
    <section className="relative z-10 mx-auto w-full max-w-6xl px-4 pt-6 pb-24 sm:px-8">
      <h2 className="mb-2 text-center font-serif text-4xl text-amber-300 italic sm:text-6xl">
        Nuestro 2026
      </h2>
      <p className="mb-10 text-center text-lg text-white/80 sm:text-xl">
        Viajes, ferias, mates, jornadas y mucho equipo.
      </p>
      <div className="columns-2 gap-4 sm:columns-3 sm:gap-6 lg:columns-4">
        {ORDEN_COLLAGE.map((n, i) => (
          <figure
            key={n}
            className="mb-4 break-inside-avoid rounded-sm bg-white p-2 pb-7 shadow-[0_10px_30px_rgba(0,0,0,0.45)] transition-transform duration-300 hover:z-10 hover:scale-105 hover:rotate-0 sm:mb-6 sm:p-2.5 sm:pb-9"
            style={{ rotate: `${[-3, 2, -1.5, 3, -2.5, 1.5][i % 6]}deg` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={FOTOS[n]} alt="" loading="lazy" className="w-full" />
          </figure>
        ))}
      </div>
    </section>
  );
}

export function PantallaNavidad({ nombre }: { nombre: string }) {
  return (
    <main className="relative min-h-svh overflow-x-hidden bg-[#04190d] text-white">
      <FondoFotos />
      <div aria-hidden className="nieve" />

      <section className="relative z-10 flex min-h-svh flex-col items-center justify-center overflow-hidden px-6 pt-16 pb-40 sm:pb-48">
        <Guirnalda lado="izquierda" />
        <Guirnalda lado="derecha" />
        <Copo className="top-[22%] left-[14%] size-10 sm:size-14" />
        <Copo className="top-[38%] left-[6%] size-8 sm:size-12" />
        <Copo className="top-[14%] right-[30%] size-9 sm:size-14" />
        <Copo className="top-[30%] right-[9%] size-8 sm:size-12" />
        <Copo className="top-[12%] left-[34%] hidden size-10 sm:block" />

        <div className="relative z-10 flex max-w-4xl flex-col items-center gap-6 text-center [text-shadow:0_2px_12px_rgba(0,0,0,0.55)] sm:gap-8">
          <ArbolNavidad className="h-48 w-auto drop-shadow-[0_0_28px_rgba(250,204,21,0.45)] sm:h-64" />

          <h1 className="flex flex-col items-center leading-none font-bold tracking-tight">
            <span className="text-5xl sm:text-7xl lg:text-8xl">¡Feliz Navidad,</span>
            <span className="mt-2 font-serif text-5xl text-amber-300 italic sm:text-7xl lg:text-8xl">
              {nombre}!
            </span>
          </h1>

          <div className="flex flex-col gap-3 text-lg text-white/90 sm:text-2xl lg:text-3xl">
            <p className="font-semibold text-white">Hoy no se trabaja.</p>
            <p>
              Gracias por todo lo que hiciste este año,{" "}
              <span className="font-semibold text-amber-200">te mereces un buen descanso.</span>
            </p>
            <p>Nos vemos pronto.</p>
          </div>

          <p className="rounded-full border-2 border-amber-300/80 bg-black/20 px-6 py-2.5 text-lg font-semibold backdrop-blur-sm sm:px-10 sm:py-3 sm:text-2xl">
            ¡Que tengas una hermosa Navidad! <span className="text-amber-300">★</span>
          </p>

          <div className="flex flex-col items-center gap-2">
            <div className="flex items-center gap-4">
              <span className="h-px w-16 bg-amber-300/60 sm:w-32" />
              <SimboloUtn className="size-9 text-white sm:size-11" />
              <span className="h-px w-16 bg-amber-300/60 sm:w-32" />
            </div>
            <p className="text-xs font-medium tracking-[0.18em] text-white/80 uppercase sm:text-sm">
              Secretaría de Asuntos Estudiantiles · UTN FRVM
            </p>
          </div>

          <a
            href="#nuestro-anio"
            className="mt-2 animate-bounce text-base font-medium text-amber-200 sm:text-lg"
          >
            Mirá nuestro año ↓
          </a>
        </div>

        <Esquina lado="izquierda" />
        <Esquina lado="derecha" />
        {/* Nieve acumulada al pie */}
        <svg
          viewBox="0 0 1000 60"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-10 w-full sm:h-16"
          aria-hidden
        >
          <path d="M0 30 Q120 0 260 24 T520 20 T780 26 T1000 14 V60 H0 Z" fill="#f8fafc" />
          <path d="M0 42 Q200 22 420 40 T1000 32 V60 H0 Z" fill="#e2e8f0" opacity="0.7" />
        </svg>
      </section>

      <div id="nuestro-anio" className="relative z-10">
        <Collage />
      </div>
    </main>
  );
}
