"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { responderConexion } from "./actions";

export function BotonesConexion({ query }: { query: string }) {
  const [pendiente, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Las Server Actions se mandan a la URL de la barra. Si por algún camino
  // de redirects quedó otra (p. ej. /oauth/autorizar, que solo acepta GET),
  // "Permitir" fallaría con 405: se corrige la URL sin recargar.
  useEffect(() => {
    if (window.location.pathname !== "/conectar") {
      window.history.replaceState(null, "", `/conectar${window.location.search}`);
    }
  }, []);

  function responder(permitir: boolean) {
    setError(null);
    start(async () => {
      const r = await responderConexion(query, permitir);
      if ("error" in r) setError(r.error);
      else window.location.assign(r.url);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          variant="outline"
          className="flex-1"
          disabled={pendiente}
          onClick={() => responder(false)}
        >
          Cancelar
        </Button>
        <Button className="flex-1" disabled={pendiente} onClick={() => responder(true)}>
          {pendiente ? "Conectando…" : "Permitir"}
        </Button>
      </div>
    </div>
  );
}
