"use client";

// global-error reemplaza al layout raíz: no carga los estilos globales ni la
// fuente ni el tema de app/layout.tsx (ver la doc de Next, "Global Error").
// Sin este import las clases de Tailwind no existían y la pantalla salía con
// la letra serif por defecto del navegador.
import "./globals.css";

import { useEffect, useState, useTransition } from "react";
import { MascotaTigre } from "@/components/features/mascota-tigre";
import { useColorPrincipalGuardado } from "@/components/features/color-principal-guardado";

// Naranja UTN por defecto (el --primary de globals.css), si la persona no
// eligió otro color o no hay nada guardado.
const COLOR_POR_DEFECTO = "#ea580c";

// Misma pila que la del layout cuando Inter (next/font) todavía no cargó.
const FUENTE = 'Inter, ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif';

// Tema claro/oscuro: next-themes (ThemeProvider del layout) no corre acá, así
// que se lee lo que guardó en localStorage ("theme"), y si es "system" o no
// hay nada, la preferencia del sistema operativo.
function temaOscuro(): boolean {
  try {
    const guardado = localStorage.getItem("theme");
    if (guardado === "dark") return true;
    if (guardado === "light") return false;
  } catch {
    // localStorage bloqueado: seguir con la preferencia del sistema
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const [isPending, startTransition] = useTransition();
  const color = useColorPrincipalGuardado() ?? COLOR_POR_DEFECTO;
  // Se aplica directo sobre <html> (el sistema externo acá es el DOM), sin
  // pasar por estado de React.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", temaOscuro());
  }, []);

  // Ver comentario equivalente en app/error.tsx: retry() (Next 16.3+)
  // re-pide los Server Components antes de re-renderizar; reset() solo
  // limpiaba el estado sin refetch, por eso "Reintentar" no siempre andaba.
  const reintentar = () => {
    startTransition(() => {
      retry();
    });
  };

  const [sinConexion, setSinConexion] = useState(
    () => typeof navigator !== "undefined" && !navigator.onLine,
  );
  useEffect(() => {
    const marcarOnline = () => setSinConexion(false);
    const marcarOffline = () => setSinConexion(true);
    window.addEventListener("online", marcarOnline);
    window.addEventListener("offline", marcarOffline);
    return () => {
      window.removeEventListener("online", marcarOnline);
      window.removeEventListener("offline", marcarOffline);
    };
  }, []);

  return (
    <html lang="es">
      <body className="bg-background text-foreground" style={{ fontFamily: FUENTE }}>
        <title>SAE · Algo salió mal</title>
        <div className="flex min-h-screen items-center justify-center px-4">
          <div className="border-border/60 bg-card flex w-full max-w-md flex-col items-center gap-2 rounded-2xl border px-8 py-12 text-center shadow-lg">
            <div
              className="mb-3 flex size-52 items-end justify-center rounded-full"
              style={{ backgroundColor: `color-mix(in oklab, ${color} 12%, transparent)` }}
            >
              <MascotaTigre
                variante={sinConexion ? "sin-conexion" : "error-global"}
                className="h-auto max-h-48 w-56 max-w-none object-contain"
              />
            </div>
            {sinConexion ? (
              <>
                <h1 className="text-2xl font-semibold">Sin conexión</h1>
                <p className="text-muted-foreground max-w-sm text-base">
                  No se pudo conectar con el servidor.
                </p>
              </>
            ) : (
              <>
                <p className="text-base font-semibold" style={{ color }}>
                  Ups
                </p>
                <h1 className="text-2xl font-semibold">Algo salió mal</h1>
                <p className="text-muted-foreground max-w-sm text-base">
                  Por favor, intentá nuevamente.
                </p>
              </>
            )}
            <button
              onClick={reintentar}
              disabled={isPending || sinConexion}
              style={sinConexion ? undefined : { backgroundColor: color }}
              className={`mt-4 rounded-lg px-6 py-3 text-base font-medium ${
                sinConexion
                  ? "bg-muted text-muted-foreground cursor-not-allowed"
                  : "text-white hover:opacity-90 disabled:opacity-60"
              }`}
            >
              Reintentar
            </button>
            <p className="text-muted-foreground mt-3 text-sm">
              Código 500{error.digest ? ` · Ref: ${error.digest}` : ""}
            </p>
          </div>
        </div>
      </body>
    </html>
  );
}
