"use client";

import { useEffect, useRef, useState } from "react";
import { NotebookPen, CircleAlert, ChevronDown, Lock } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { guardarBitacora } from "./actions";

type BitacoraValues = {
  hecho: string | null;
  pendiente: string | null;
  observaciones: string | null;
};

type Props = {
  bitacoraHoy: BitacoraValues | null;
  prefillHecho: string;
  // Si ya pasó el cierre del turno de hoy y a qué hora es ("13:00" turno
  // mañana, "22:00" turno tarde) — ver 057_bitacora_cierre_por_turno.sql.
  cerrada: boolean;
  cierre: string;
};

type Estado = "sin-cargar" | "pendiente" | "guardando" | "guardada" | "error";

// Cuánto esperar sin teclear antes de guardar solo.
const ESPERA_GUARDADO_MS = 1500;

export function BitacoraCard({ bitacoraHoy, prefillHecho, cerrada: cerradaInicial, cierre }: Props) {
  const [hecho, setHecho] = useState(bitacoraHoy?.hecho ?? prefillHecho);
  const [pendiente, setPendiente] = useState(bitacoraHoy?.pendiente ?? "");
  const [observaciones, setObservaciones] = useState(bitacoraHoy?.observaciones ?? "");
  const [estado, setEstado] = useState<Estado>(bitacoraHoy ? "guardada" : "sin-cargar");
  const [cerrada, setCerrada] = useState(cerradaInicial);
  const [error, setError] = useState<string | null>(null);
  // Siempre arranca colapsada — el formulario se llevaba la mayor parte del
  // espacio de la columna. Si todavía no se cargó, el aviso "Sin cargar" del
  // encabezado queda como recordatorio.
  const [abierta, setAbierta] = useState(false);

  // Guardado automático: los valores más recientes, si hay cambios sin
  // guardar y si hay un guardado en curso viven en refs para que un guardado
  // que termina sepa si tiene que mandar otro (se tipeó mientras viajaba) sin
  // pisar el orden de los pedidos.
  const valores = useRef({ hecho, pendiente, observaciones });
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
    const v = valores.current;
    const resultado = await guardarBitacora({
      hecho: v.hecho.trim(),
      pendiente: v.pendiente.trim(),
      observaciones: v.observaciones.trim(),
    }).catch(() => ({ error: "No se pudo guardar la bitácora. Probá de nuevo.", cerrada: false }));
    enCurso.current = false;
    if (resultado.error) {
      if (resultado.cerrada) {
        setCerrada(true);
        sucio.current = false;
      } else {
        // Queda marcada para reintentar con el próximo cambio o al salir.
        sucio.current = true;
      }
      setEstado("error");
      setError(resultado.error);
      return;
    }
    if (sucio.current) {
      void guardar();
    } else {
      setEstado("guardada");
    }
  }

  function editar(campo: keyof typeof valores.current, setter: (v: string) => void) {
    return (value: string) => {
      setter(value);
      valores.current = { ...valores.current, [campo]: value };
      sucio.current = true;
      setEstado("pendiente");
      if (temporizador.current) clearTimeout(temporizador.current);
      temporizador.current = setTimeout(() => void guardar(), ESPERA_GUARDADO_MS);
    };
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

  const sinCargar = !cerrada && estado === "sin-cargar";
  const vacia = cerrada && !bitacoraHoy && estado === "sin-cargar";

  let descripcion: string;
  if (cerrada) {
    descripcion = vacia
      ? `Cerró a las ${cierre} sin cargar.`
      : `Cerró a las ${cierre} — ya no se puede editar.`;
  } else if (estado === "sin-cargar") {
    descripcion = `Qué hiciste y qué quedó pendiente. Se guarda sola a las ${cierre}.`;
  } else {
    descripcion = `Se guarda sola mientras escribís. Cierra a las ${cierre}.`;
  }

  let estadoGuardado: string | null = null;
  if (estado === "pendiente" || estado === "guardando") estadoGuardado = "Guardando…";
  else if (estado === "guardada") estadoGuardado = "Guardado ✓";

  return (
    <Collapsible open={abierta} onOpenChange={setAbierta}>
      <Card>
        <CollapsibleTrigger
          nativeButton={false}
          render={<CardHeader className="cursor-pointer select-none pb-2 pt-4 px-4" />}
        >
          <CardTitle className="flex items-center gap-2 font-semibold">
            <NotebookPen className="size-4 text-muted-foreground shrink-0" />
            Bitácora del día
            <span className="ml-auto flex items-center gap-1.5 shrink-0">
              {sinCargar && (
                <span className="flex items-center gap-1 rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-800">
                  <CircleAlert className="size-3" />
                  Sin cargar
                </span>
              )}
              {cerrada && (
                <span className="flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground">
                  <Lock className="size-3" />
                  Cerrada
                </span>
              )}
              <ChevronDown
                className={`size-4 text-muted-foreground transition-transform ${abierta ? "rotate-180" : ""}`}
              />
            </span>
          </CardTitle>
          {!abierta && (
            <CardDescription className="text-sm">{descripcion}</CardDescription>
          )}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="flex flex-col gap-3 px-4 pb-4 pt-1">
            <p className="text-sm text-muted-foreground">{descripcion}</p>
            {vacia ? null : (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label className="text-sm text-muted-foreground">Qué hice</Label>
                  <Textarea
                    value={hecho}
                    onChange={(e) => editar("hecho", setHecho)(e.target.value)}
                    onBlur={() => void guardar()}
                    readOnly={cerrada}
                    className="min-h-20 text-sm"
                    placeholder="Tareas y actividades de hoy..."
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label className="text-sm text-muted-foreground">Qué quedó pendiente</Label>
                  <Textarea
                    value={pendiente}
                    onChange={(e) => editar("pendiente", setPendiente)(e.target.value)}
                    onBlur={() => void guardar()}
                    readOnly={cerrada}
                    className="min-h-14 text-sm"
                    placeholder="Para retomar mañana..."
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label className="text-sm text-muted-foreground">Observaciones</Label>
                  <Textarea
                    value={observaciones}
                    onChange={(e) => editar("observaciones", setObservaciones)(e.target.value)}
                    onBlur={() => void guardar()}
                    readOnly={cerrada}
                    className="min-h-14 text-sm"
                    placeholder="Opcional..."
                  />
                </div>
              </>
            )}
            {error && <p className="text-destructive text-sm">{error}</p>}
            {!cerrada && estadoGuardado && (
              <p className="self-end text-sm text-muted-foreground" aria-live="polite">
                {estadoGuardado}
              </p>
            )}
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
