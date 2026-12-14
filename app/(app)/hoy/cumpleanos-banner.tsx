"use client";

import { useEffect } from "react";
import confetti from "canvas-confetti";
import { Cake, PartyPopper } from "lucide-react";

type Cumpleanero = { id: string; nombre: string };

function primerNombre(nombre: string) {
  return nombre.trim().split(/\s+/)[0];
}

function listar(nombres: string[]) {
  if (nombres.length <= 1) return nombres.join("");
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

// Saludo de cumpleaños en /hoy (ver 059_cumpleanos.sql): a quien cumple le
// dice "¡Feliz cumpleaños!" con confetti (una vez por día y navegador, no en
// cada visita a /hoy); al resto del equipo le avisa quién cumple.
export function CumpleanosBanner({
  cumpleaneros,
  miId,
}: {
  cumpleaneros: Cumpleanero[];
  miId: string;
}) {
  const esMiCumple = cumpleaneros.some((c) => c.id === miId);
  const otros = cumpleaneros.filter((c) => c.id !== miId).map((c) => primerNombre(c.nombre));

  useEffect(() => {
    if (!esMiCumple) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const clave = `sae:cumple-festejado:${miId}:${new Date().toDateString()}`;
    try {
      if (localStorage.getItem(clave)) return;
      localStorage.setItem(clave, "1");
    } catch {
      // Sin localStorage, se festeja igual.
    }
    const opciones = { particleCount: 90, spread: 75, startVelocity: 45 };
    void confetti({ ...opciones, angle: 60, origin: { x: 0, y: 0.7 } });
    void confetti({ ...opciones, angle: 120, origin: { x: 1, y: 0.7 } });
  }, [esMiCumple, miId]);

  const yo = cumpleaneros.find((c) => c.id === miId);

  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-xl border border-pink-200 bg-gradient-to-r from-pink-50 via-amber-50 to-sky-50 px-4 py-3 dark:border-pink-900/50 dark:from-pink-950/40 dark:via-amber-950/30 dark:to-sky-950/40"
    >
      <span aria-hidden className="text-2xl leading-none">
        {esMiCumple ? "🎂" : "🎉"}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        {yo ? (
          <>
            <p className="flex items-center gap-1.5 font-semibold">
              <Cake className="size-4 shrink-0 text-pink-600 dark:text-pink-400" />
              ¡Feliz cumpleaños, {primerNombre(yo.nombre)}!
            </p>
            <p className="text-muted-foreground text-sm">
              Todo el equipo te desea un gran día, cumpleañero/a.
              {otros.length > 0 &&
                ` Hoy también cumple${otros.length > 1 ? "n" : ""} ${listar(otros)}.`}
            </p>
          </>
        ) : (
          <>
            <p className="flex items-center gap-1.5 font-semibold">
              <PartyPopper className="size-4 shrink-0 text-pink-600 dark:text-pink-400" />
              ¡Hoy cumple{otros.length > 1 ? "n" : ""} años {listar(otros)}!
            </p>
            <p className="text-muted-foreground text-sm">
              ¡Manda{otros.length > 1 ? "les" : "le"} un saludo! 🎈
            </p>
          </>
        )}
      </div>
    </div>
  );
}
