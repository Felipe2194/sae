"use client";

// Marca de una respuesta de Frevi, debajo de cada respuesta del chat de prueba.
// Un toque en "Bien" la marca; "Mal" abre un formulario corto (motivo,
// respuesta correcta y fuente, todo opcional salvo el motivo) que va a la
// bandeja de revisión (/frevi/revision).

import { useState, useTransition } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { TIPOS_PROBLEMA, type TipoProblema } from "@/lib/frevi/marcas";
import { marcarRespuesta } from "./actions";

type Estado = "sin_marcar" | "bien" | "abierto" | "mal";

export function MarcarRespuesta({ mensajeId }: { mensajeId: string }) {
  const [estado, setEstado] = useState<Estado>("sin_marcar");
  const [tipo, setTipo] = useState<TipoProblema>("falta_dato");
  const [correcta, setCorrecta] = useState("");
  const [fuente, setFuente] = useState("");
  const [pendiente, iniciar] = useTransition();

  function enviar(resultado: "correcta" | "incorrecta") {
    iniciar(async () => {
      const r = await marcarRespuesta({
        mensajeId,
        resultado,
        tipoProblema: resultado === "correcta" ? null : tipo,
        respuestaCorrecta: correcta,
        fuente,
      });
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      setEstado(resultado === "correcta" ? "bien" : "mal");
      toast.success(resultado === "correcta" ? "Marcada como bien." : "Marcada. Queda en la bandeja de revisión.");
    });
  }

  if (estado === "bien" || estado === "mal") {
    return (
      <div className="text-muted-foreground flex items-center gap-2 text-xs">
        {estado === "bien" ? "Marcaste esta respuesta como bien." : "Marcaste esta respuesta para revisar."}
        <button type="button" className="underline" onClick={() => setEstado("sin_marcar")}>
          Cambiar
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pendiente}
          onClick={() => enviar("correcta")}
          aria-label="La respuesta está bien"
        >
          <ThumbsUp className="size-4" /> Bien
        </Button>
        <Button
          type="button"
          size="sm"
          variant={estado === "abierto" ? "secondary" : "ghost"}
          disabled={pendiente}
          onClick={() => setEstado(estado === "abierto" ? "sin_marcar" : "abierto")}
          aria-label="La respuesta está mal o no sirve"
        >
          <ThumbsDown className="size-4" /> Mal
        </Button>
      </div>

      {estado === "abierto" && (
        <form
          className="bg-background flex flex-col gap-2 rounded-md border p-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            enviar("incorrecta");
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="font-medium">¿Qué pasó?</span>
            <select
              className="bg-background rounded-md border px-2 py-1.5"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoProblema)}
            >
              {Object.entries(TIPOS_PROBLEMA).map(([valor, etiqueta]) => (
                <option key={valor} value={valor}>
                  {etiqueta}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Respuesta correcta (si la sabés)</span>
            <Textarea
              value={correcta}
              onChange={(e) => setCorrecta(e.target.value)}
              rows={3}
              maxLength={3000}
              placeholder="Cómo debería haber respondido"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Fuente (opcional)</span>
            <Input
              value={fuente}
              onChange={(e) => setFuente(e.target.value)}
              maxLength={500}
              placeholder="Resolución, link del sitio, mail de bedelía…"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEstado("sin_marcar")}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={pendiente}>
              {pendiente ? "Guardando…" : "Guardar marca"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
