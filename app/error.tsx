"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { MascotaTigre } from "@/components/features/mascota-tigre";
import {
  EstiloColorPrincipal,
  useColorPrincipalGuardado,
} from "@/components/features/color-principal-guardado";

// Blobs decorativos (círculos difuminados, no el mural completo de
// lib/fondos.ts — ese trae una base sólida pensada para cubrir toda la
// pantalla, se vería mal recortada a un círculo). Mismos tonos que los
// temas "Atardecer", "Lavanda" y "Océano" de /perfil, como color puro. La
// intensidad entre modo claro/oscuro la maneja el dark:opacity-* de cada
// blob, no el color en sí.
// El primero sigue el color del sistema (--primary) en vez del salmón fijo
// de "Atardecer", para que el fondo acompañe el color elegido en /perfil.
const BLOB_PRINCIPAL =
  "radial-gradient(circle, color-mix(in oklab, var(--primary) 90%, transparent) 0%, color-mix(in oklab, var(--primary) 45%, transparent) 55%, transparent 75%)";
const BLOB_LAVANDA =
  "radial-gradient(circle, rgba(160,80,220,0.9) 0%, rgba(250,181,158,0.5) 55%, transparent 75%)";
const BLOB_OCEANO =
  "radial-gradient(circle, rgba(79,172,254,0.9) 0%, rgba(0,242,254,0.5) 55%, transparent 75%)";

export default function Error({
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
  const colorPrincipal = useColorPrincipalGuardado();

  // retry() (Next 16.3+) reemplaza al viejo hack de router.refresh() + reset():
  // vuelve a pedir los Server Components del segmento antes de re-renderizar,
  // en vez de reusar lo que Next tenga cacheado del fallo. reset() solo
  // limpiaba el estado de error sin refetch, por eso "Reintentar" a veces no
  // hacía nada.
  const reintentar = () => {
    startTransition(() => {
      retry();
    });
  };

  // Sin conexión, retry() solo repetiría el mismo error con lo que el
  // cliente tiene en memoria: el botón recarga la página entera (como F5),
  // que vuelve a pedir todo al servidor cuando la red ya volvió.
  const recargar = () => window.location.reload();

  // Si el navegador se quedó sin conexión se lo decimos, en vez de dejar que
  // lo descubra a los golpes.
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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4">
      <EstiloColorPrincipal color={colorPrincipal} />
      {/* Fondo animado — mismos gradientes que el fondo "glass" personal de
          /perfil, para que la pantalla de error se sienta parte de la
          misma app y no un template genérico pegado encima. */}
      <div className="absolute inset-0 -z-10 bg-background">
        <motion.div
          className="absolute -top-32 -left-32 h-96 w-96 rounded-full opacity-40 blur-3xl dark:opacity-25"
          style={{ background: BLOB_PRINCIPAL }}
          animate={{ x: [0, 40, -20, 0], y: [0, 30, -10, 0] }}
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute top-1/3 -right-40 h-[28rem] w-[28rem] rounded-full opacity-40 blur-3xl dark:opacity-20"
          style={{ background: BLOB_LAVANDA }}
          animate={{ x: [0, -30, 20, 0], y: [0, -20, 15, 0] }}
          transition={{ duration: 26, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute bottom-[-8rem] left-1/3 h-80 w-80 rounded-full opacity-30 blur-3xl dark:opacity-15"
          style={{ background: BLOB_OCEANO }}
          animate={{ x: [0, 25, -25, 0], y: [0, -25, 10, 0] }}
          transition={{ duration: 20, repeat: Infinity, ease: "easeInOut" }}
        />
      </div>

      <div className="border-border/60 bg-card/70 flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border px-8 py-12 text-center shadow-lg backdrop-blur-xl">
        <motion.div
          className="bg-primary/10 flex size-52 items-end justify-center rounded-full"
          animate={{ y: [0, -6, 0] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        >
          <MascotaTigre
            variante={sinConexion ? "sin-conexion" : "500"}
            className="h-auto max-h-48 w-56 max-w-none object-contain"
          />
        </motion.div>

        {sinConexion ? (
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold text-balance">Sin conexión</h1>
            <p className="text-muted-foreground max-w-sm text-base text-balance">
              Parece que no tenés internet.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold text-balance">Qué difícil.......</h1>
            <p className="text-muted-foreground max-w-sm text-base text-balance">
              Estamos trabajando para solucionarlo.
            </p>
          </div>
        )}

        <div className="mt-2 flex items-center gap-3">
          <Button
            className="h-11 px-6 text-base"
            onClick={sinConexion ? recargar : reintentar}
            disabled={isPending}
          >
            Reintentar
          </Button>
          {!sinConexion && (
            <Button
              variant="outline"
              className="h-11 px-6 text-base"
              nativeButton={false}
              render={<Link href="/hoy" />}
            >
              Ir a Hoy
            </Button>
          )}
        </div>

        <p className="text-muted-foreground mt-1 text-sm">
          Código 500{error.digest ? ` · Ref: ${error.digest}` : ""}
        </p>

        {process.env.NODE_ENV === "development" && !sinConexion && (
          <details className="text-muted-foreground mt-2 w-full text-left text-xs">
            <summary className="cursor-pointer select-none">Detalle (solo en desarrollo)</summary>
            <pre className="bg-muted mt-1 overflow-x-auto rounded-md p-2 whitespace-pre-wrap break-words">
              {error.message}
              {error.digest ? `\n${error.digest}` : ""}
            </pre>
          </details>
        )}
      </div>
    </div>
  );
}
