"use client";

import { Button } from "@/components/ui/button";
import { TextoFrevi } from "@/lib/frevi/formato";
import type { GuardadaRevision } from "@/lib/frevi/guardadas";
import { cambiarGuardada } from "../actions";
import { fecha, useAccion } from "./revision-cliente";

// Pestaña Guardadas: respuestas del modelo que se están sirviendo (o esperan
// aprobación) a quienes hacen la misma pregunta, sin volver a llamar al modelo.
// Vencen solas al terminar el día y se tiran al publicar otra versión, con una
// marca Mal o cuando alguien reformula. Acá se pueden aprobar (si
// FREVI_CACHE_REVISION=1) o descartar a mano.

export function GuardadasCliente({
  guardadas,
  activa,
  puedeAprobar,
}: {
  guardadas: GuardadaRevision[];
  activa: boolean;
  puedeAprobar: boolean;
}) {
  return (
    <section className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm">
        {activa
          ? "Cuando muchos preguntan lo mismo, Frevi responde una vez con el modelo y a los demás les da esa misma respuesta al instante, sin costo. Vencen al terminar el día."
          : "La caché de respuestas está apagada (FREVI_CACHE_RESPUESTAS). Lo que aparezca acá es de cuando estaba prendida."}
      </p>
      {guardadas.length === 0 && <p className="text-muted-foreground text-sm">No hay respuestas guardadas vigentes.</p>}
      {guardadas.map((g) => (
        <Fila key={g.id} g={g} puedeAprobar={puedeAprobar} />
      ))}
    </section>
  );
}

function Fila({ g, puedeAprobar }: { g: GuardadaRevision; puedeAprobar: boolean }) {
  const { pendiente, correr } = useAccion();
  return (
    <article className="dark:bg-card flex flex-col gap-2 rounded-lg border bg-white p-4 text-sm shadow-sm">
      <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {g.estado === "pendiente" ? (
          <span className="font-medium text-amber-700 dark:text-amber-400">Espera aprobación</span>
        ) : (
          <span>Se está sirviendo</span>
        )}
        <span>
          Usada {g.usos} {g.usos === 1 ? "vez" : "veces"}
        </span>
        <span>{g.origen === "precarga" ? "Precargada" : "Guardada"}: {fecha(g.creadoEl)}</span>
        <span>Vence: {fecha(g.venceEl)}</span>
      </div>
      <div>
        <div className="text-muted-foreground text-xs">Pregunta</div>
        <div className="whitespace-pre-wrap">{g.pregunta}</div>
      </div>
      <div className="bg-muted max-h-48 overflow-auto rounded-md px-3 py-2 whitespace-pre-wrap">
        <TextoFrevi texto={g.texto} />
      </div>
      <div className="flex flex-wrap gap-2">
        {g.estado === "pendiente" && puedeAprobar && (
          <Button
            size="sm"
            disabled={pendiente}
            onClick={() => correr(() => cambiarGuardada(g.id, "activa"), "Aprobada: se sirve desde ahora.")}
          >
            Aprobar
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={pendiente}
          onClick={() => correr(() => cambiarGuardada(g.id, "descartada"), "Descartada: la próxima vez responde el modelo.")}
        >
          Descartar
        </Button>
      </div>
    </article>
  );
}
