"use client";

// Marca de una respuesta de Frevi, debajo de cada respuesta del chat de prueba.
// Un toque en "Bien" la marca; "Mal" abre un formulario corto.
//
// - Quien puede publicar (aprobador o admin) corrige en el momento: escribe la
//   respuesta correcta como le sale, se ordena con el formato de Frevi, la
//   revisa y la publica. Queda como pregunta frecuente aprobada en una versión
//   nueva, sin pasar por la bandeja.
// - El resto (o quien prefiera que otro la revise) la manda a la bandeja de
//   revisión (/frevi/revision), como antes.

import { useState, useTransition } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { adivinarTema, TEMAS, TIPOS_PROBLEMA, type Tema, type TipoProblema } from "@/lib/frevi/marcas";
import { corregirYPublicar, marcarRespuesta, ordenarRespuesta } from "./actions";

type Estado = "sin_marcar" | "bien" | "abierto" | "revisando" | "mal" | "publicada";

export function MarcarRespuesta({
  mensajeId,
  pregunta = "",
  puedePublicar = false,
}: {
  mensajeId: string;
  /** Lo que preguntó el estudiante: se usa para ordenar la corrección y adivinar el tema. */
  pregunta?: string;
  puedePublicar?: boolean;
}) {
  const [estado, setEstado] = useState<Estado>("sin_marcar");
  const [tipo, setTipo] = useState<TipoProblema>("falta_dato");
  const [correcta, setCorrecta] = useState("");
  const [fuente, setFuente] = useState("");
  // Paso de revisión: la versión ordenada, que se puede editar antes de publicar.
  const [ordenada, setOrdenada] = useState("");
  const [tema, setTema] = useState<Tema>(() => adivinarTema(pregunta));
  const [version, setVersion] = useState<number | null>(null);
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

  // Ordena lo que escribió la persona y pasa al paso de revisión. Si no se puede
  // ordenar (o cambiaría datos), sigue con su texto tal cual.
  function revisar() {
    iniciar(async () => {
      const r = pregunta ? await ordenarRespuesta({ pregunta, respuesta: correcta }) : null;
      if (r && "error" in r) toast.error(r.error);
      setOrdenada(r && !("error" in r) ? r.respuesta : correcta);
      setEstado("revisando");
    });
  }

  function publicarCorreccion() {
    iniciar(async () => {
      const r = await corregirYPublicar({ mensajeId, tipoProblema: tipo, respuesta: ordenada, fuente, tema });
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      setVersion(r.numero);
      setEstado("publicada");
      toast.success(`Corrección publicada (versión ${r.numero}).`);
    });
  }

  if (estado === "bien" || estado === "mal" || estado === "publicada") {
    return (
      <div className="text-muted-foreground flex items-center gap-2 text-xs">
        {estado === "bien"
          ? "Marcaste esta respuesta como bien."
          : estado === "mal"
            ? "Marcaste esta respuesta para revisar."
            : `Corregida y publicada en la versión ${version}. Desde ahora Frevi responde con esto.`}
        {estado !== "publicada" && (
          <button type="button" className="underline" onClick={() => setEstado("sin_marcar")}>
            Cambiar
          </button>
        )}
      </div>
    );
  }

  return (
    // Con un formulario abierto ocupa todo el ancho (pasa a su propia línea); si no, va al lado de "Copiar".
    <div className={cn("flex flex-col gap-2", (estado === "abierto" || estado === "revisando") && "w-full")}>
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
          variant={estado === "abierto" || estado === "revisando" ? "secondary" : "ghost"}
          disabled={pendiente}
          onClick={() => setEstado(estado === "sin_marcar" ? "abierto" : "sin_marcar")}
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
            if (puedePublicar && correcta.trim()) revisar();
            else enviar("incorrecta");
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="font-medium">Respuesta correcta{puedePublicar ? "" : " (si la sabés)"}</span>
            <Textarea
              value={correcta}
              onChange={(e) => setCorrecta(e.target.value)}
              rows={3}
              maxLength={3000}
              autoFocus
              placeholder={
                puedePublicar ? "Escribila como te salga: después se ordena sola" : "Cómo debería haber respondido"
              }
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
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
              <span className="font-medium">Fuente (opcional)</span>
              <Input
                value={fuente}
                onChange={(e) => setFuente(e.target.value)}
                maxLength={500}
                placeholder="Cartel de la oficina, link, quién lo confirmó…"
              />
            </label>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEstado("sin_marcar")}>
              Cancelar
            </Button>
            {puedePublicar ? (
              <>
                <Button type="button" size="sm" variant="outline" disabled={pendiente} onClick={() => enviar("incorrecta")}>
                  Mandar a la bandeja
                </Button>
                <Button type="submit" size="sm" disabled={pendiente || !correcta.trim()}>
                  {pendiente ? "Ordenando…" : "Revisar y publicar"}
                </Button>
              </>
            ) : (
              <Button type="submit" size="sm" disabled={pendiente}>
                {pendiente ? "Guardando…" : "Guardar marca"}
              </Button>
            )}
          </div>
        </form>
      )}

      {estado === "revisando" && (
        <form
          className="bg-background flex flex-col gap-2 rounded-md border p-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            publicarCorreccion();
          }}
        >
          <div className="text-muted-foreground text-xs">
            Así la va a dar Frevi cuando pregunten esto. Revisala: podés editarla.
          </div>
          <Textarea
            value={ordenada}
            onChange={(e) => setOrdenada(e.target.value)}
            rows={7}
            maxLength={3000}
            required
            disabled={pendiente}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-muted-foreground flex items-center gap-2 text-xs">
              Tema
              <select
                className="bg-background text-foreground rounded-md border px-2 py-1"
                value={tema}
                onChange={(e) => setTema(e.target.value as Tema)}
              >
                {TEMAS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="ghost" disabled={pendiente} onClick={() => setEstado("abierto")}>
                Volver a mi texto
              </Button>
              <Button type="submit" size="sm" disabled={pendiente || !ordenada.trim()}>
                {pendiente ? "Publicando…" : "Publicar corrección"}
              </Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
