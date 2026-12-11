export { Selector, type Opcion } from "@/components/features/selector";

// Clases del chip de una beca según su estado.
export const CHIP_ESTADO = {
  activa: "bg-green-100 text-green-900 border-green-300 dark:bg-green-950 dark:text-green-200 dark:border-green-800",
  rechazada: "bg-red-100 text-red-900 border-red-300 dark:bg-red-950 dark:text-red-200 dark:border-red-800",
  baja: "bg-muted text-muted-foreground border-transparent line-through",
} as const;
