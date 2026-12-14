import type { Metadata } from "next";
import { GaleriaGlass } from "./galeria-glass";

export const metadata: Metadata = { title: "Galería Liquid Glass" };

// Preview Liquid Glass (rama preview-liquid-glass): todos los componentes de
// components/liquid-glass con contenido del sistema, para ver cómo quedarían.
export default function GlassPage() {
  return <GaleriaGlass />;
}
