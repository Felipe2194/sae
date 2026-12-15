"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FreviIcono } from "@/components/features/frevi-icono";
import { TextoFrevi } from "@/lib/frevi/formato";

type Modo = "publicada" | "borrador";
interface Mensaje {
  rol: "estudiante" | "frevi";
  texto: string;
}

export function FreviChat({ hayPublicacion }: { hayPublicacion: boolean }) {
  // Sin publicación aprobada, el modo "publicada" responde 409: arranca en borrador.
  const [modo, setModo] = useState<Modo>(hayPublicacion ? "publicada" : "borrador");
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [pregunta, setPregunta] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const conversacion = useRef<string | null>(null);

  function nuevaConversacion(m: Modo) {
    conversacion.current = null;
    setMensajes([]);
    setError(null);
    setModo(m);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const texto = pregunta.trim();
    if (!texto || enviando) return;
    setEnviando(true);
    setError(null);
    setPregunta("");
    setMensajes((m) => [...m, { rol: "estudiante", texto }, { rol: "frevi", texto: "" }]);

    try {
      const res = await fetch("/api/frevi/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pregunta: texto, modo, conversacionId: conversacion.current ?? undefined }),
      });
      if (!res.ok || !res.body) {
        const cuerpo = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(cuerpo?.error ?? "No se pudo enviar la pregunta.");
      }
      conversacion.current = res.headers.get("x-frevi-conversacion") ?? conversacion.current;

      const lector = res.body.getReader();
      const decodificador = new TextDecoder();
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        const parte = decodificador.decode(value, { stream: true });
        setMensajes((m) => {
          const copia = [...m];
          const ultimo = copia[copia.length - 1];
          copia[copia.length - 1] = { ...ultimo, texto: ultimo.texto + parte };
          return copia;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar la pregunta.");
      // Saca la respuesta vacía que quedó esperando.
      setMensajes((m) => (m[m.length - 1]?.texto === "" ? m.slice(0, -1) : m));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Base:</span>
        <Button
          type="button"
          size="sm"
          variant={modo === "publicada" ? "default" : "outline"}
          disabled={enviando || !hayPublicacion}
          onClick={() => nuevaConversacion("publicada")}
        >
          Publicada
        </Button>
        <Button
          type="button"
          size="sm"
          variant={modo === "borrador" ? "default" : "outline"}
          disabled={enviando}
          onClick={() => nuevaConversacion("borrador")}
        >
          Borrador
        </Button>
        {!hayPublicacion && (
          <span className="text-muted-foreground">Todavía no hay una versión publicada.</span>
        )}
        {mensajes.length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ml-auto"
            disabled={enviando}
            onClick={() => nuevaConversacion(modo)}
          >
            Nueva conversación
          </Button>
        )}
      </div>

      {/* Fondo opaco: el fondo de la app (con la decoración de temporada) se
          veía a través del chat y costaba leer. */}
      <div className="dark:bg-card flex min-h-64 flex-col gap-3 rounded-lg border bg-white p-4 shadow-sm">
        {mensajes.length === 0 && (
          <p className="text-muted-foreground text-sm">
            Preguntá como lo haría un estudiante. Por ejemplo: &ldquo;¿Cuándo empiezan las clases en
            2027?&rdquo;
          </p>
        )}
        {mensajes.map((m, i) =>
          m.rol === "estudiante" ? (
            <div
              key={i}
              className="bg-primary text-primary-foreground ml-auto max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap"
            >
              {m.texto}
            </div>
          ) : (
            <div key={i} className="mr-auto flex max-w-[85%] items-start gap-2">
              <FreviIcono className="size-8 shrink-0" />
              <div className="bg-muted rounded-lg px-3 py-2 text-sm whitespace-pre-wrap">
                {m.texto.trimStart() ? (
                  <TextoFrevi texto={m.texto.trimStart()} />
                ) : enviando && i === mensajes.length - 1 ? (
                  "…"
                ) : null}
              </div>
            </div>
          ),
        )}
      </div>

      {error && <p className="text-destructive text-sm">{error}</p>}

      <form onSubmit={enviar} className="flex flex-col gap-2">
        <Textarea
          value={pregunta}
          onChange={(e) => setPregunta(e.target.value)}
          placeholder="Escribí una pregunta…"
          maxLength={2000}
          rows={3}
          className="dark:bg-card bg-white"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="flex justify-end">
          <Button type="submit" disabled={enviando || !pregunta.trim()}>
            {enviando ? "Respondiendo…" : "Enviar"}
          </Button>
        </div>
      </form>
    </div>
  );
}
