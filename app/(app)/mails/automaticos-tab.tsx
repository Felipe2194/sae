"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Zap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Selector } from "@/components/features/selector";
import { EVENTOS_MAIL } from "@/lib/mails/eventos";
import { guardarDisparador } from "./actions";
import type { Disparador, Plantilla } from "./tipos";

const NINGUNA = "_";

export function AutomaticosTab({
  plantillas,
  disparadores,
  puedeEditar,
}: {
  plantillas: Plantilla[];
  disparadores: Disparador[];
  puedeEditar: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground max-w-2xl text-sm">
        Mails que salen solos cuando pasa algo en otro módulo. Cada alumno lo recibe una sola vez por
        evento, aunque el cambio se haga dos veces.
      </p>
      {EVENTOS_MAIL.map((ev) => (
        <FilaEvento
          key={ev.evento}
          evento={ev}
          actual={disparadores.find((d) => d.evento === ev.evento) ?? null}
          plantillas={plantillas.filter((p) => p.modulo === ev.modulo || p.modulo === "general")}
          puedeEditar={puedeEditar}
        />
      ))}
    </div>
  );
}

function FilaEvento({
  evento,
  actual,
  plantillas,
  puedeEditar,
}: {
  evento: (typeof EVENTOS_MAIL)[number];
  actual: Disparador | null;
  plantillas: Plantilla[];
  puedeEditar: boolean;
}) {
  const [plantillaId, setPlantillaId] = useState(actual?.plantilla_id ?? NINGUNA);
  const [activo, setActivo] = useState(actual?.activo ?? true);
  const [isPending, startTransition] = useTransition();

  function guardar(nuevaPlantilla: string, nuevoActivo: boolean) {
    const antes = { plantillaId, activo };
    setPlantillaId(nuevaPlantilla);
    setActivo(nuevoActivo);
    startTransition(async () => {
      const r = await guardarDisparador(
        evento.evento,
        nuevaPlantilla === NINGUNA ? null : nuevaPlantilla,
        nuevoActivo,
      );
      if ("error" in r) {
        toast.error(r.error);
        setPlantillaId(antes.plantillaId);
        setActivo(antes.activo);
      }
    });
  }

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-4 p-4">
        <Zap className="text-muted-foreground size-5 shrink-0" />
        <div className="min-w-56 flex-1">
          <p className="font-medium">{evento.label}</p>
          <p className="text-muted-foreground text-sm">{evento.descripcion}</p>
        </div>
        <Selector
          className="w-72"
          value={plantillaId}
          onChange={(v) => guardar(v, activo)}
          opciones={[
            { value: NINGUNA, label: "No mandar nada" },
            ...plantillas.map((p) => ({ value: p.id, label: p.nombre })),
          ]}
          ariaLabel={`Plantilla para ${evento.label}`}
          disabled={!puedeEditar || isPending}
        />
        {plantillaId !== NINGUNA && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={activo}
              onCheckedChange={(v) => guardar(plantillaId, !!v)}
              disabled={!puedeEditar || isPending}
            />
            Activo
          </label>
        )}
      </CardContent>
    </Card>
  );
}
