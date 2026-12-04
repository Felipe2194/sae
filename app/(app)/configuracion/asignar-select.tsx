"use client";

import { useState, useTransition } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { asignarTarea } from "./actions";

type Usuario = { id: string; nombre: string };

const SIN_ASIGNAR = "_none";

// Select del sistema (Base UI) y no un <select> nativo: el nativo abría la
// lista con la tipografía del sistema operativo, distinta a la de la app.
export function AsignarSelect({
  tareaId,
  responsableId,
  usuarios,
}: {
  tareaId: string;
  responsableId: string | null;
  usuarios: Usuario[];
}) {
  const [isPending, startTransition] = useTransition();
  const [valor, setValor] = useState(responsableId ?? SIN_ASIGNAR);

  const items = {
    [SIN_ASIGNAR]: "Sin asignar",
    ...Object.fromEntries(usuarios.map((u) => [u.id, u.nombre])),
  };

  function cambiar(v: string | null) {
    const nuevo = v ?? SIN_ASIGNAR;
    setValor(nuevo);
    startTransition(() => asignarTarea(tareaId, nuevo === SIN_ASIGNAR ? null : nuevo));
  }

  return (
    <Select value={valor} onValueChange={cambiar} items={items} disabled={isPending}>
      <SelectTrigger
        className="h-8 w-full text-sm md:w-[180px]"
        aria-label="Responsable"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={SIN_ASIGNAR}>Sin asignar</SelectItem>
        {usuarios.map((u) => (
          <SelectItem key={u.id} value={u.id}>
            {u.nombre}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
