"use client";

import { useEffect } from "react";

// En temporada navideña cambia el ícono de la pestaña por la versión de
// Navidad (public/icon-navidad.png). Los íconos normales salen de
// app/icon.png y app/favicon.ico (estáticos); acá solo se les cambia el
// href mientras esté montado, y al salir de la app vuelven solos.
export function IconoNavidad() {
  useEffect(() => {
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')];
    const originales = links.map((l) => l.href);
    links.forEach((l) => {
      l.href = "/icon-navidad.png";
      l.type = "image/png";
    });
    return () => links.forEach((l, i) => (l.href = originales[i]));
  }, []);
  return null;
}
