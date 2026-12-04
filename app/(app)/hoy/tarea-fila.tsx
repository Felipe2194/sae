"use client";

import { mensajeDeError } from "@/lib/errores";
import { useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CalendarDays, Users, Flag } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { toggleTarea } from "./actions";

const TIPO_LABEL: Record<string, string> = {
  evento: "Evento",
  entrega: "Entrega",
  reunion: "Reunión",
};

// Misma bandera que tarea-card.tsx (tablero): un punto se confundía con el
// punto de color del área/proyecto, la bandera es una forma distinta y de
// lectura inmediata como "prioridad".
const PRIORIDAD_COLOR: Record<string, string> = {
  baja: "text-slate-300",
  media: "text-amber-500",
  alta: "text-red-500",
};

type TareaFilaProps = {
  id: string;
  titulo: string;
  estado: string;
  prioridad: string;
  tipo: string;
  areaNombre: string | null;
  fecha: string | null;
  fechaRelativa: string | null;
  vencida: boolean;
  paraTodos?: boolean;
  // Nombre de quien creó la tarea.
  creadaPor?: string | null;
  // "Mis tareas de hoy" no permite tildarlas hechas desde acá — hay que
  // entrar a leerlas antes. En ese modo la fila entera es un link a
  // /tablero?tarea=<id> (ver el efecto que lo consume en tablero-cliente.tsx)
  // en vez de tener un checkbox de completar.
  soloLectura?: boolean;
};

export function TareaFila({
  id,
  titulo,
  estado,
  prioridad,
  tipo,
  areaNombre,
  fechaRelativa,
  vencida,
  paraTodos,
  creadaPor,
  soloLectura,
}: TareaFilaProps) {
  const [isPending, startTransition] = useTransition();

  function handleToggle() {
    startTransition(async () => {
      try {
        await toggleTarea(id, estado);
      } catch (err) {
        toast.error(
          mensajeDeError(err, "No se pudo actualizar la tarea."),
        );
      }
    });
  }

  const hecha = estado === "hecha";

  const contenido = (
    <div
      className={`tarea-regalo-fila flex items-start gap-3 py-2.5 transition-opacity ${isPending ? "opacity-50" : ""} ${soloLectura ? "hover:bg-muted/50 -mx-2 rounded-md px-2" : ""}`}
    >
      {!soloLectura && (
        <Checkbox
          checked={hecha}
          onCheckedChange={handleToggle}
          disabled={isPending}
          className="mt-0.5 shrink-0"
        />
      )}

      <div className="flex-1 min-w-0">
        <div className="flex items-start gap-1.5">
          <Flag
            className={`mt-[3px] size-3 shrink-0 ${PRIORIDAD_COLOR[prioridad] ?? "text-slate-300"}`}
            fill="currentColor"
            aria-label={`Prioridad ${prioridad}`}
          />
          <p
            className={`tarea-titulo text-sm leading-snug ${hecha ? "text-muted-foreground line-through" : "font-medium"}`}
          >
            {titulo}
          </p>
        </div>
        {(areaNombre || creadaPor) && (
          <span className="text-xs text-muted-foreground truncate mt-0.5 block pl-[18px]">
            {areaNombre}
            {areaNombre && creadaPor && " · "}
            {creadaPor && <>Creada por {creadaPor.split(" ")[0]}</>}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {paraTodos && (
          <Badge
            variant="outline"
            className="text-[11px] px-1.5 py-0 font-normal gap-1"
            title="Tarea para todo el equipo — la puede tomar cualquiera"
          >
            <Users className="size-3" />
            Compartida
          </Badge>
        )}
        {TIPO_LABEL[tipo] && (
          <Badge variant="outline" className="text-[11px] px-1.5 py-0 font-normal">
            {TIPO_LABEL[tipo]}
          </Badge>
        )}
        {fechaRelativa && (
          <span
            className={`flex items-center gap-1 text-[12px] ${
              vencida ? "text-destructive font-medium" : "text-muted-foreground"
            }`}
          >
            <CalendarDays className="size-3" />
            {fechaRelativa}
          </span>
        )}
      </div>
    </div>
  );

  if (soloLectura) {
    return (
      <Link href={`/tablero?tarea=${id}`} className="block">
        {contenido}
      </Link>
    );
  }

  return contenido;
}
