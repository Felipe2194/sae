"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { FilePlus2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MODULOS_MAIL } from "@/lib/mails/variables";
import { cambiarPlantillaActiva } from "./actions";
import { PlantillaEditor } from "./plantilla-editor";
import { diaCorto, type Plantilla } from "./tipos";

const LABEL_MODULO = Object.fromEntries(MODULOS_MAIL.map((m) => [m.value, m.label]));

export function PlantillasTab({
  plantillas,
  puedeEditar,
  miEmail,
  onCargarSugeridas,
  cargando,
}: {
  plantillas: Plantilla[];
  puedeEditar: boolean;
  miEmail: string;
  onCargarSugeridas: () => void;
  cargando: boolean;
}) {
  const [editando, setEditando] = useState<Plantilla | "nueva" | null>(null);
  const [isPending, startTransition] = useTransition();

  function alternarActiva(p: Plantilla) {
    startTransition(async () => {
      const r = await cambiarPlantillaActiva(p.id, !p.activa);
      if ("error" in r) toast.error(r.error);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {puedeEditar && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setEditando("nueva")}>
            <FilePlus2 className="size-4" />
            Nueva plantilla
          </Button>
          {plantillas.length > 0 && (
            <Button size="sm" variant="outline" onClick={onCargarSugeridas} disabled={cargando}>
              <Sparkles className="size-4" />
              Cargar sugeridas que falten
            </Button>
          )}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {plantillas.map((p) => (
          <Card key={p.id} className={p.activa ? "" : "opacity-60"}>
            <CardContent className="flex flex-col gap-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  className="text-left font-medium hover:underline"
                  onClick={() => setEditando(p)}
                >
                  {p.nombre}
                </button>
                <div className="flex shrink-0 gap-1">
                  <Badge variant="outline">{LABEL_MODULO[p.modulo]}</Badge>
                  {!p.activa && <Badge variant="secondary">Desactivada</Badge>}
                </div>
              </div>
              <p className="text-muted-foreground truncate text-sm">Asunto: {p.asunto}</p>
              <p className="text-muted-foreground line-clamp-2 text-xs whitespace-pre-line">{p.cuerpo}</p>
              <div className="text-muted-foreground flex items-center justify-between gap-2 pt-1 text-xs">
                <span>
                  Versión {p.version}
                  {p.actualizada_por && ` · ${p.actualizada_por}`} ·{" "}
                  {diaCorto(p.actualizada_en)}
                </span>
                <span className="flex gap-1">
                  <Button size="xs" variant="ghost" onClick={() => setEditando(p)}>
                    {puedeEditar ? "Editar" : "Ver"}
                  </Button>
                  {puedeEditar && (
                    <Button size="xs" variant="ghost" onClick={() => alternarActiva(p)} disabled={isPending}>
                      {p.activa ? "Desactivar" : "Activar"}
                    </Button>
                  )}
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {editando && (
        <PlantillaEditor
          plantilla={editando === "nueva" ? null : editando}
          puedeEditar={puedeEditar}
          miEmail={miEmail}
          onClose={() => setEditando(null)}
        />
      )}
    </div>
  );
}
