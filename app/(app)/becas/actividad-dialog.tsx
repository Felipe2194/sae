"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActividadInput } from "./asistencia-actions";

export function ActividadDialog({
  inicial,
  fechaInicial,
  onGuardar,
  onClose,
}: {
  inicial?: ActividadInput;
  fechaInicial?: string;
  onGuardar: (data: ActividadInput) => Promise<void>;
  onClose: () => void;
}) {
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [fecha, setFecha] = useState(inicial?.fecha ?? fechaInicial ?? "");
  const [lugar, setLugar] = useState(inicial?.lugar ?? "");
  const [notas, setNotas] = useState(inicial?.notas ?? "");
  const [radio, setRadio] = useState(String(inicial?.radio_m ?? 200));
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    await onGuardar({ nombre, fecha, lugar, notas, radio_m: Number.parseInt(radio, 10) || 200 });
    setGuardando(false);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={guardar} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{inicial ? "Editar actividad" : "Nueva actividad"}</DialogTitle>
            <DialogDescription>
              El lugar exacto no hace falta marcarlo: se toma de tu celular cuando pedís la asistencia.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">Nombre</Label>
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} required autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">Fecha</Label>
              <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">Radio permitido (m)</Label>
              <Input
                type="number"
                min={50}
                max={2000}
                step={10}
                value={radio}
                onChange={(e) => setRadio(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">Lugar (para referencia)</Label>
            <Input value={lugar} onChange={(e) => setLugar(e.target.value)} placeholder="Ej: Aula Magna" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">Notas</Label>
            <Textarea value={notas} onChange={(e) => setNotas(e.target.value)} rows={2} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
