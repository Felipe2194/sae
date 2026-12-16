"use client";

// "Actualizar un dato" (aprobador o admin): se escribe el cambio como sale
// ("hay que cambiar los horarios de fútbol masculino: ahora los martes de 8 a 9
// en el club X"), Frevi encuentra dónde está ese dato y muestra el antes y el
// después; recién al confirmar se publica. Ver lib/frevi/cambios.ts.

import { useState, useTransition } from "react";
import { PencilLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { prepararCambio, publicarCambio, type VistaCambio } from "./actions";

export function ActualizarDato({ className }: { className?: string }) {
  const [abierto, setAbierto] = useState(false);
  const [pedido, setPedido] = useState("");
  const [vista, setVista] = useState<VistaCambio | null>(null);
  const [pendiente, iniciar] = useTransition();

  function cerrar() {
    setAbierto(false);
    setVista(null);
  }

  function preparar() {
    iniciar(async () => {
      const r = await prepararCambio(pedido);
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      setVista(r.vista);
    });
  }

  function publicar() {
    if (!vista) return;
    iniciar(async () => {
      const r = await publicarCambio({ pedido, ediciones: vista.ediciones, nuevaFaq: vista.nuevaFaq });
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      toast.success(`Dato actualizado y publicado (versión ${r.numero}).`);
      setPedido("");
      cerrar();
    });
  }

  const listo = vista && !vista.falta;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        aria-label="Actualizar un dato"
        className={cn("bg-card/80 h-9 rounded-full px-3 backdrop-blur sm:h-10 sm:px-3.5", className)}
        onClick={() => setAbierto(true)}
      >
        <PencilLine aria-hidden="true" />
        <span className="hidden sm:inline">Actualizar un dato</span>
      </Button>

      <Dialog open={abierto} onOpenChange={(o) => (o ? setAbierto(true) : cerrar())}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Actualizar un dato</DialogTitle>
            <DialogDescription>
              Escribí qué cambió, como se lo dirías a alguien del equipo. Frevi busca dónde está ese dato, te
              muestra cómo queda y recién lo publica cuando confirmás.
            </DialogDescription>
          </DialogHeader>

          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (listo) publicar();
              else preparar();
            }}
          >
            <Textarea
              value={pedido}
              onChange={(e) => {
                setPedido(e.target.value);
                if (vista) setVista(null); // el pedido cambió: hay que volver a prepararlo
              }}
              rows={4}
              maxLength={2000}
              autoFocus
              disabled={pendiente}
              placeholder="Ej.: Hay que cambiar los horarios de fútbol masculino: ahora entrenan los martes de 8 a 9 en el club Ameghino."
            />

            {vista?.falta && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
                <span className="font-medium">Falta un dato: </span>
                {vista.falta}
                <div className="text-muted-foreground mt-1 text-xs">Completá el pedido y preparalo de nuevo.</div>
              </div>
            )}

            {listo && (
              <div className="flex flex-col gap-3">
                <p className="text-sm font-medium">{vista.resumen}</p>
                {vista.ediciones.map((e, i) => (
                  <div key={i} className="flex flex-col gap-1.5 rounded-md border p-3 text-sm">
                    <div className="text-muted-foreground text-xs">
                      {e.tipo === "documento" ? `Archivo: ${e.titulo}` : e.titulo}
                    </div>
                    <Diferencia antes={e.buscar} despues={e.reemplazar} />
                    {e.sinAprobar && (
                      <div className="text-xs text-amber-700 dark:text-amber-400">
                        Este archivo tenía cambios sin aprobar: al publicar se aprueban también.
                      </div>
                    )}
                  </div>
                ))}
                {vista.nuevaFaq && (
                  <div className="flex flex-col gap-1.5 rounded-md border p-3 text-sm">
                    <div className="text-muted-foreground text-xs">
                      Pregunta frecuente nueva ({vista.nuevaFaq.tema})
                    </div>
                    <div className="font-medium">{vista.nuevaFaq.pregunta}</div>
                    <div className="rounded bg-emerald-500/10 px-2 py-1 whitespace-pre-wrap">{vista.nuevaFaq.respuesta}</div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" onClick={cerrar} disabled={pendiente}>
                Cancelar
              </Button>
              {listo && (
                <Button type="button" variant="outline" onClick={preparar} disabled={pendiente}>
                  Preparar de nuevo
                </Button>
              )}
              <Button type="submit" disabled={pendiente || !pedido.trim()}>
                {pendiente ? (listo ? "Publicando…" : "Buscando el dato…") : listo ? "Publicar cambio" : "Preparar cambio"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Diferencia({ antes, despues }: { antes: string; despues: string }) {
  return (
    <div className="flex flex-col gap-1 font-mono text-xs break-words whitespace-pre-wrap">
      <div className="rounded bg-red-500/10 px-2 py-1 text-red-800 line-through decoration-red-800/40 dark:text-red-300">
        {antes}
      </div>
      <div className="rounded bg-emerald-500/10 px-2 py-1 text-emerald-800 dark:text-emerald-300">{despues}</div>
    </div>
  );
}
