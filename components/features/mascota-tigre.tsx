export type VarianteTigre = "404" | "500" | "sin-conexion" | "error-global";

type Props = { variante: VarianteTigre; className?: string };

// Mascota de las pantallas de error (404, error, global-error): una
// ilustración distinta por caso, en public/errores/. Se recortaron de una
// lámina con los seis paneles, con el fondo sacado (PNG transparente), así
// que se ven igual sobre el modo claro y el oscuro. Son imágenes fijas a
// color, no íconos vectoriales como el resto de la app (lucide, monocromo).
export function MascotaTigre({ variante, className }: Props) {
  // eslint-disable-next-line @next/next/no-img-element -- imagen local fija, sin necesidad de la optimización de next/image
  return <img src={`/errores/tigre-${variante}.png`} alt="" className={className} />;
}
