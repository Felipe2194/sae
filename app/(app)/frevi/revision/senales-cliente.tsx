"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TextoFrevi } from "@/lib/frevi/formato";
import { adivinarTema, TEMAS } from "@/lib/frevi/marcas";
import type { GrupoSenales } from "@/lib/frevi/senales-db";
import { crearFichaDesdeSenales, descartarSenales } from "../actions";
import { fecha, useAccion } from "./revision-cliente";

// Pestaña Señales: preguntas que Frevi no supo contestar ("no tengo ese dato")
// o que los estudiantes tuvieron que volver a hacer con otras palabras. Nadie
// las marcó: salen solas de las consultas. Cada grupo se convierte en una
// pregunta frecuente en borrador (que después aprueba un aprobador y se
// publica) o se descarta.

export function SenalesCliente({ grupos, sinDato7d }: { grupos: GrupoSenales[]; sinDato7d: number }) {
  return (
    <section className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm">
        Frevi dijo que no tenía el dato en {sinDato7d} {sinDato7d === 1 ? "respuesta" : "respuestas"} los últimos 7 días.
        Abajo están agrupadas por pregunta, las más repetidas primero. Una ficha nueva sale en borrador y llega al chat
        cuando un aprobador la aprueba y se publica.
      </p>
      {grupos.length === 0 && (
        <p className="text-muted-foreground text-sm">
          No hay señales abiertas. Cuando Frevi no tenga un dato o alguien tenga que reformular, aparece acá.
        </p>
      )}
      {grupos.map((g) => (
        <Grupo key={g.clave} grupo={g} />
      ))}
    </section>
  );
}

function Grupo({ grupo: g }: { grupo: GrupoSenales }) {
  const { pendiente, correr } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [verRespuesta, setVerRespuesta] = useState(false);
  const [tema, setTema] = useState<string>(() => adivinarTema(g.pregunta ?? g.clave));
  const [pregunta, setPregunta] = useState(g.pregunta ?? g.clave);
  const [respuesta, setRespuesta] = useState("");
  const [fuente, setFuente] = useState("");

  return (
    <article className="dark:bg-card flex flex-col gap-3 rounded-lg border bg-white p-4 text-sm shadow-sm">
      <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <span>Última: {fecha(g.ultima)}</span>
        {g.sinDato > 0 && (
          <span className="font-medium text-amber-700 dark:text-amber-400">
            Sin dato {g.sinDato} {g.sinDato === 1 ? "vez" : "veces"}
          </span>
        )}
        {g.reformuladas > 0 && (
          <span className="font-medium text-amber-700 dark:text-amber-400">
            Reformulada {g.reformuladas} {g.reformuladas === 1 ? "vez" : "veces"}
          </span>
        )}
        {g.alumnos > 0 && (
          <span className="font-medium text-red-700 dark:text-red-400">
            Mal de alumnos: {g.alumnos}
            {g.datoViejo ? " (dato viejo)" : ""}
          </span>
        )}
      </div>
      <div>
        <div className="text-muted-foreground text-xs">Pregunta</div>
        <div className="whitespace-pre-wrap">{g.pregunta ?? g.clave}</div>
      </div>
      {g.otrasFormas.length > 0 && (
        <div>
          <div className="text-muted-foreground text-xs">Después volvieron a preguntar así</div>
          <ul className="list-disc pl-5">
            {g.otrasFormas.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <button type="button" className="text-muted-foreground text-xs underline" onClick={() => setVerRespuesta(!verRespuesta)}>
          {verRespuesta ? "Ocultar lo que respondió Frevi" : "Ver lo que respondió Frevi"}
        </button>
        {verRespuesta && (
          <div className="bg-muted mt-1 max-h-48 overflow-auto rounded-md px-3 py-2 whitespace-pre-wrap">
            <TextoFrevi texto={g.respuesta} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={abierto ? "secondary" : "outline"} onClick={() => setAbierto(!abierto)}>
          Crear ficha
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pendiente}
          onClick={() => correr(() => descartarSenales(g.clave), "Señales descartadas.")}
        >
          Descartar
        </Button>
      </div>

      {abierto && (
        <form
          className="flex flex-col gap-2 rounded-md border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            correr(
              () => crearFichaDesdeSenales({ clave: g.clave, tema, pregunta, respuesta, fuente }),
              "Ficha creada en borrador. Falta que la apruebe un aprobador y publicar.",
              () => setAbierto(false),
            );
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="font-medium">Tema</span>
            <select className="bg-background rounded-md border px-2 py-1.5" value={tema} onChange={(e) => setTema(e.target.value)}>
              {TEMAS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Pregunta (como la haría un estudiante)</span>
            <Input value={pregunta} onChange={(e) => setPregunta(e.target.value)} maxLength={300} required />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Respuesta correcta</span>
            <Textarea value={respuesta} onChange={(e) => setRespuesta(e.target.value)} rows={6} maxLength={3000} required />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Fuente</span>
            <Input
              value={fuente}
              onChange={(e) => setFuente(e.target.value)}
              maxLength={500}
              placeholder="Resolución, link oficial, área que lo confirmó"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={pendiente}>
              {pendiente ? "Guardando…" : "Crear en borrador"}
            </Button>
          </div>
        </form>
      )}
    </article>
  );
}
