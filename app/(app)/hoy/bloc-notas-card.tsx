"use client";

import { useEffect, useRef, useState } from "react";
import { StickyNote } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { guardarBlocNotas } from "./actions";

type Props = { contenido: string };

type Estado = "quieto" | "pendiente" | "guardando" | "guardado" | "error";

// Cuánto esperar sin teclear antes de guardar solo.
const ESPERA_GUARDADO_MS = 1200;

// Bloc de notas de los administradores (en lugar de la "Bitácora del día",
// ver 058_bloc_notas_admin.sql): una sola nota personal para pendientes y
// recordatorios, que queda guardada de un día para el otro. Solo la ve su
// dueño. Siempre abierta: es para tenerla a mano.
//
// Guardado automático con el mismo esquema que bitacora-card.tsx: el último
// valor y si hay cambios sin guardar viven en refs, para que un guardado que
// termina sepa si tiene que mandar otro sin desordenar los pedidos.
export function BlocNotasCard({ contenido: inicial }: Props) {
  const [texto, setTexto] = useState(inicial);
  const [estado, setEstado] = useState<Estado>("quieto");
  const [error, setError] = useState<string | null>(null);

  const valor = useRef(inicial);
  const sucio = useRef(false);
  const enCurso = useRef(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function guardar() {
    if (temporizador.current) {
      clearTimeout(temporizador.current);
      temporizador.current = null;
    }
    if (!sucio.current || enCurso.current) return;
    sucio.current = false;
    enCurso.current = true;
    setEstado("guardando");
    setError(null);
    const resultado = await guardarBlocNotas(valor.current).catch(() => ({
      error: "No se pudo guardar la nota. Probá de nuevo.",
    }));
    enCurso.current = false;
    if (resultado.error) {
      // Queda marcada para reintentar con el próximo cambio o al salir.
      sucio.current = true;
      setEstado("error");
      setError(resultado.error);
      return;
    }
    if (sucio.current) void guardar();
    else setEstado("guardado");
  }

  function editar(nuevo: string) {
    setTexto(nuevo);
    valor.current = nuevo;
    sucio.current = true;
    setEstado("pendiente");
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => void guardar(), ESPERA_GUARDADO_MS);
  }

  // Si cambia de pestaña o cierra la página con algo sin guardar, se manda
  // en el momento en vez de esperar el temporizador.
  useEffect(() => {
    function alOcultar() {
      if (document.visibilityState === "hidden") void guardar();
    }
    document.addEventListener("visibilitychange", alOcultar);
    return () => {
      document.removeEventListener("visibilitychange", alOcultar);
      if (temporizador.current) clearTimeout(temporizador.current);
    };
    // guardar solo lee refs: no hace falta re-suscribir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let estadoTexto: string | null = null;
  if (estado === "pendiente" || estado === "guardando") estadoTexto = "Guardando…";
  else if (estado === "guardado") estadoTexto = "Guardado ✓";

  return (
    <Card className="border-amber-200/70 bg-amber-50/60 dark:border-amber-900/40 dark:bg-amber-950/20">
      <CardHeader className="px-4 pt-4 pb-2">
        <CardTitle className="flex items-center gap-2 font-semibold">
          <StickyNote className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          Bloc de notas
          {estadoTexto && (
            <span
              className="text-muted-foreground ml-auto text-xs font-normal"
              aria-live="polite"
            >
              {estadoTexto}
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 px-4 pb-4 pt-1">
        <Textarea
          value={texto}
          onChange={(e) => editar(e.target.value)}
          onBlur={() => void guardar()}
          aria-label="Bloc de notas"
          maxLength={20000}
          className="min-h-48 resize-y bg-background/70 text-sm leading-relaxed"
          placeholder={"Pendientes, cosas para recordar…\n- Llamar a…\n- Revisar…"}
        />
        <p className="text-muted-foreground text-xs">
          Solo lo ves vos. Se guarda solo y queda de un día para el otro.
        </p>
        {error && <p className="text-destructive text-sm">{error}</p>}
      </CardContent>
    </Card>
  );
}
