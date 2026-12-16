// Fondo de la pantalla de Frevi: manchas de color que flotan despacio y una
// trama de puntos (las animaciones están en globals.css, sección Frevi).
// Es decoración: no recibe clics ni lo leen los lectores de pantalla.
export function FondoFrevi() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div className="frevi-mancha -top-48 -left-36 size-[34rem] bg-[color-mix(in_oklab,var(--primary)_55%,transparent)] dark:bg-[color-mix(in_oklab,var(--primary)_35%,transparent)]" />
      <div className="frevi-mancha -right-28 -bottom-52 size-[30rem] bg-amber-300/60 [animation-duration:30s] dark:bg-amber-700/30" />
      <div className="frevi-mancha top-1/3 left-[58%] size-[21rem] bg-[color-mix(in_oklab,var(--primary)_30%,transparent)] [animation-duration:36s] dark:bg-[color-mix(in_oklab,var(--primary)_20%,transparent)]" />
      <div className="frevi-puntos absolute inset-0" />
    </div>
  );
}
