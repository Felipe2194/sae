"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TextoFrevi } from "@/lib/frevi/formato";
import { MOTIVOS_ALUMNO, type MotivoAlumno } from "@/lib/frevi/alumnos";

// Chat público: preguntas, respuestas en streaming y Bien / Mal en cada
// respuesta de Frevi (con un motivo corto si es Mal). No pide ni guarda nombre.

interface Mensaje {
  rol: "estudiante" | "frevi";
  texto: string;
  id?: string;
  origen?: string;
  marca?: "bien" | "mal";
}

export function ChatAlumnos() {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [pregunta, setPregunta] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [llena, setLlena] = useState(false);
  const conversacion = useRef<string | null>(null);

  function nueva() {
    conversacion.current = null;
    setMensajes([]);
    setError(null);
    setLlena(false);
  }

  async function enviar() {
    const texto = pregunta.trim();
    if (!texto || enviando) return;
    setEnviando(true);
    setError(null);
    setPregunta("");
    setMensajes((m) => [...m, { rol: "estudiante", texto }, { rol: "frevi", texto: "" }]);
    try {
      const res = await fetch("/api/frevi-alumnos/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pregunta: texto, conversacionId: conversacion.current ?? undefined }),
      });
      if (!res.ok || !res.body) {
        const cuerpo = (await res.json().catch(() => null)) as { error?: string; codigo?: string } | null;
        if (cuerpo?.codigo === "conversacion") setLlena(true);
        // Si cambió la red (otra IP), la conversación anterior ya no es suya: empieza otra.
        if (res.status === 404 && conversacion.current) conversacion.current = null;
        throw new Error(cuerpo?.error ?? "No se pudo enviar la pregunta.");
      }
      conversacion.current = res.headers.get("x-frevi-conversacion") ?? conversacion.current;
      const id = res.headers.get("x-frevi-mensaje") ?? undefined;
      const origen = res.headers.get("x-frevi-origen") ?? "modelo";
      setMensajes((m) => {
        const copia = [...m];
        copia[copia.length - 1] = { ...copia[copia.length - 1], id, origen };
        return copia;
      });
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
      setMensajes((m) => (m[m.length - 1]?.texto === "" ? m.slice(0, -2) : m));
      setPregunta(texto);
    } finally {
      setEnviando(false);
    }
  }

  function marcada(id: string, marca: "bien" | "mal") {
    setMensajes((m) => m.map((x) => (x.id === id ? { ...x, marca } : x)));
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex flex-1 flex-col gap-3">
        {mensajes.length === 0 && (
          <p className="text-muted-foreground text-sm">
            Preguntame sobre inscripciones, correlativas, becas, trámites, fechas o a qué área ir.
          </p>
        )}
        {mensajes.map((m, i) =>
          m.rol === "estudiante" ? (
            <div key={i} className="bg-primary text-primary-foreground max-w-[85%] self-end rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap">
              {m.texto}
            </div>
          ) : (
            <div key={i} className="flex max-w-[95%] flex-col gap-1 self-start">
              <div className="dark:bg-card rounded-2xl border bg-white px-3 py-2 text-sm">
                {m.texto ? <TextoFrevi texto={m.texto} /> : <span className="text-muted-foreground">Pensando…</span>}
              </div>
              {m.id && m.texto && (m.origen === "modelo" || m.origen === "faq" || m.origen === "guardada") && !(enviando && i === mensajes.length - 1) && (
                <Marcar id={m.id} marca={m.marca} onMarcada={marcada} />
              )}
            </div>
          ),
        )}
      </div>

      <div className="flex flex-col gap-2">
        {error && <p className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        {llena ? (
          <Button variant="outline" onClick={nueva}>
            Empezar otra conversación
          </Button>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              enviar();
            }}
          >
            <Textarea
              value={pregunta}
              onChange={(e) => setPregunta(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  enviar();
                }
              }}
              maxLength={800}
              rows={2}
              placeholder="Escribí tu pregunta"
              aria-label="Tu pregunta"
            />
            <Button type="submit" disabled={enviando || !pregunta.trim()}>
              Enviar
            </Button>
          </form>
        )}
        <p className="text-muted-foreground text-xs">
          Frevi es un asistente automático de la SAE y puede equivocarse: confirmá fechas y trámites con el área que
          corresponda. No escribas tu nombre, DNI ni legajo. Guardamos las preguntas y respuestas, sin datos tuyos, por
          90 días para mejorar Frevi.
        </p>
      </div>
    </div>
  );
}

function Marcar({ id, marca, onMarcada }: { id: string; marca?: "bien" | "mal"; onMarcada: (id: string, m: "bien" | "mal") => void }) {
  const [eligiendo, setEligiendo] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function mandar(bien: boolean, motivo?: MotivoAlumno) {
    setEnviando(true);
    const r = await fetch("/api/frevi-alumnos/marca", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mensajeId: id, bien, motivo }),
    }).catch(() => null);
    setEnviando(false);
    if (r?.ok) {
      onMarcada(id, bien ? "bien" : "mal");
      setEligiendo(false);
    }
  }

  if (marca) {
    return <span className="text-muted-foreground text-xs">{marca === "bien" ? "Gracias por avisar." : "Gracias, lo vamos a revisar."}</span>;
  }
  if (eligiendo) {
    return (
      <div className="flex flex-wrap items-center gap-1 text-xs">
        <span className="text-muted-foreground">¿Qué pasó?</span>
        {(Object.keys(MOTIVOS_ALUMNO) as MotivoAlumno[]).map((m) => (
          <Button key={m} size="sm" variant="outline" className="h-7 text-xs" disabled={enviando} onClick={() => mandar(false, m)}>
            {MOTIVOS_ALUMNO[m].texto}
          </Button>
        ))}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1 text-xs">
      <span className="text-muted-foreground">¿Te sirvió?</span>
      <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={enviando} onClick={() => mandar(true)}>
        Sí
      </Button>
      <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={enviando} onClick={() => setEligiendo(true)}>
        No
      </Button>
    </div>
  );
}
