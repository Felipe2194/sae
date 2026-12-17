"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { adivinarTema, TEMAS } from "@/lib/frevi/marcas";
import type { GrupoRanking } from "@/lib/frevi/ranking";
import { crearFichaDesdeRanking, sumarVariantes } from "../actions";
import { useAccion } from "./revision-cliente";

// Ranking de la semana: las preguntas más hechas en los últimos 7 días,
// agrupadas aunque estén escritas distinto. Para cada grupo: cuántas veces,
// cuántas quedaron sin dato o marcadas Mal, y si ya hay ficha. Si hay ficha,
// las formas nuevas se suman como variantes (las aprueba un aprobador); si no
// hay, se crea la ficha en borrador con esas formas como variantes.

export function RankingCliente({ grupos }: { grupos: GrupoRanking[] }) {
  return (
    <section className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm">
        Las {grupos.length || ""} preguntas más hechas de los últimos 7 días, agrupadas aunque estén escritas distinto.
        Primero conviene mirar las que no tienen ficha o quedaron sin dato.
      </p>
      {grupos.length === 0 && <p className="text-muted-foreground text-sm">Todavía no hay preguntas esta semana.</p>}
      <ol className="flex flex-col gap-3">
        {grupos.map((g, i) => (
          <Grupo key={g.clave} grupo={g} puesto={i + 1} />
        ))}
      </ol>
    </section>
  );
}

function Grupo({ grupo: g, puesto }: { grupo: GrupoRanking; puesto: number }) {
  const { pendiente, correr } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [tema, setTema] = useState<string>(() => adivinarTema(g.pregunta));
  const [pregunta, setPregunta] = useState(g.pregunta);
  const [respuesta, setRespuesta] = useState("");
  const [fuente, setFuente] = useState("");
  const otrasFormas = g.formas.map((f) => f.pregunta).filter((p) => p !== pregunta);

  return (
    <li className="dark:bg-card flex flex-col gap-3 rounded-lg border bg-white p-4 text-sm shadow-sm">
      <div className="flex items-baseline gap-3">
        <span className="text-muted-foreground w-6 text-right font-semibold">{puesto}</span>
        <div className="flex-1">
          <div className="font-medium">{g.pregunta}</div>
          <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <span>
              {g.veces} {g.veces === 1 ? "vez" : "veces"}
            </span>
            {g.porFaq > 0 && <span>{g.porFaq} con ficha sin modelo</span>}
            {g.sinDato > 0 && <span className="font-medium text-amber-700 dark:text-amber-400">{g.sinDato} sin dato</span>}
            {g.mal > 0 && <span className="text-destructive font-medium">{g.mal} marcadas Mal</span>}
            {g.ficha ? (
              <span className="text-primary">
                Ficha {g.ficha.estado === "aprobada" ? "aprobada" : "en borrador"}: {g.ficha.pregunta}
              </span>
            ) : (
              <span className="font-medium">Sin ficha</span>
            )}
          </div>
        </div>
      </div>

      {g.formas.length > 1 && (
        <div className="pl-9">
          <div className="text-muted-foreground text-xs">Cómo lo preguntaron</div>
          <ul className="list-disc pl-5">
            {g.formas.map((f) => (
              <li key={f.pregunta}>
                {f.pregunta} <span className="text-muted-foreground text-xs">({f.veces})</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2 pl-9">
        {g.ficha && g.formasNuevas.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={pendiente}
            onClick={() =>
              correr(
                () => sumarVariantes({ faqId: g.ficha!.id, variantes: g.formasNuevas }),
                "Variantes propuestas. Falta que las apruebe un aprobador y publicar.",
              )
            }
          >
            Sumar {g.formasNuevas.length === 1 ? "1 forma" : `${g.formasNuevas.length} formas`} como variantes
          </Button>
        )}
        {!g.ficha && (
          <Button size="sm" variant={abierto ? "secondary" : "outline"} onClick={() => setAbierto(!abierto)}>
            Crear ficha
          </Button>
        )}
      </div>

      {abierto && !g.ficha && (
        <form
          className="ml-9 flex flex-col gap-2 rounded-md border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            correr(
              () => crearFichaDesdeRanking({ tema, pregunta, respuesta, fuente, variantes: otrasFormas }),
              "Ficha creada en borrador, con las otras formas como variantes.",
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
            <span className="font-medium">Pregunta</span>
            <Input value={pregunta} onChange={(e) => setPregunta(e.target.value)} maxLength={300} required />
          </label>
          {otrasFormas.length > 0 && (
            <p className="text-muted-foreground text-xs">Las otras {otrasFormas.length} formas se guardan como variantes.</p>
          )}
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
    </li>
  );
}
