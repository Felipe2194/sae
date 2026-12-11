"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { obtenerMailsDeEstudiante } from "@/app/(app)/mails/actions";
import { ESTADO_ENVIO, fechaCorta, type EnvioFila } from "@/app/(app)/mails/tipos";

// Mails que recibió un alumno, para su ficha (Becas, Seminario). Muestra
// los de los módulos que la persona tiene permitidos (RLS).
export function MailsDelAlumno({ estudianteId }: { estudianteId: string }) {
  const [mails, setMails] = useState<EnvioFila[] | null>(null);

  useEffect(() => {
    let vigente = true;
    obtenerMailsDeEstudiante(estudianteId)
      .then((m) => vigente && setMails(m))
      .catch(() => vigente && setMails([]));
    return () => {
      vigente = false;
    };
  }, [estudianteId]);

  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">Mails enviados</h3>
      {mails === null ? (
        <p className="text-muted-foreground text-sm">Cargando…</p>
      ) : mails.length === 0 ? (
        <p className="text-muted-foreground text-sm">Todavía no se le mandó ningún mail desde el sistema.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {mails.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground w-24 shrink-0 text-xs tabular-nums">
                {fechaCorta(m.enviado_en ?? m.creado_en, true)}
              </span>
              <Badge className={cn("border", ESTADO_ENVIO[m.estado].clase)}>{ESTADO_ENVIO[m.estado].label}</Badge>
              <span className="min-w-0 flex-1 truncate">{m.asunto}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
