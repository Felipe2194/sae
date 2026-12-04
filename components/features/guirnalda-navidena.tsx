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

// Fondo de temporada: reemplaza el que cada quien eligió en /perfil
// mientras dure la decoración. Rojo y verde suaves sobre crema (claro) o
// sobre un verde pino muy oscuro (oscuro), para que las tarjetas "glass"
// se sigan leyendo bien encima.
export const FONDO_NAVIDAD = {
  light:
    "radial-gradient(70% 60% at 100% 0%, rgba(220,38,38,0.32) 0%, transparent 65%), radial-gradient(75% 65% at 0% 100%, rgba(22,128,61,0.34) 0%, transparent 66%), radial-gradient(40% 35% at 55% 55%, rgba(234,179,8,0.12) 0%, transparent 70%), #fbf6ee",
  dark:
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
