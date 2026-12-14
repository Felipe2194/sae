import { cn } from "@/lib/utils";

// Personaje de Frevi (public/frevi/frevi-128.png, recortado de
// personaje/Cuatro aves mascota en círculos naranjas.png del repo asistente-utn).
// Se usa como ícono de la sección en el menú y como avatar en el chat, con la
// misma firma que los íconos de lucide (recibe className).
export function FreviIcono({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/frevi/frevi-128.png"
      alt=""
      aria-hidden="true"
      width={128}
      height={128}
      className={cn("rounded-full object-cover", className)}
    />
  );
}
