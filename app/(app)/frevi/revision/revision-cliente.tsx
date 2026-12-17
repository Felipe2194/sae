"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TextoFrevi } from "@/lib/frevi/formato";
import { adivinarTema, TEMAS, TIPOS_PROBLEMA } from "@/lib/frevi/marcas";
import type { FaqPorAprobar, ItemBandeja, Resumen } from "@/lib/frevi/revision";
import type { BloqueoActivo } from "@/lib/frevi/uso";
import type { VariantesPorAprobar } from "@/lib/frevi/ranking-db";
import {
  aprobarPreguntaFrecuente,
  aprobarVariantesFaq,
  descartarVariantesFaq,
  cerrarMarca,
  levantarBloqueo,
  ordenarRespuesta,
  proponerPreguntaFrecuente,
  publicarVersion,
  sumarAPruebas,
} from "../actions";



const usd = (n: number) => `US$ ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
export const fecha = (d: Date) =>
  new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Cordoba",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(d));

export function useAccion() {
  const [pendiente, iniciar] = useTransition();
  const correr = (fn: () => Promise<{ ok: true } | { error: string }>, exito: string, despues?: () => void) =>
    iniciar(async () => {
      const r = await fn();
      if ("error" in r) toast.error(r.error);
      else {
        toast.success(exito);
        despues?.();
      }
    });
  return { pendiente, correr };
}

function Numero({ titulo, valor, nota }: { titulo: string; valor: string | number; nota?: string }) {
  return (
    <div className="dark:bg-card rounded-lg border bg-white p-3">
      <div className="text-muted-foreground text-xs">{titulo}</div>
      <div className="text-xl font-semibold">{valor}</div>
      {nota && <div className="text-muted-foreground text-xs">{nota}</div>}
    </div>
  );
}

export function RevisionCliente(props: {
  items: ItemBandeja[];
  numeros: Resumen;
  faqs: FaqPorAprobar[];
  variantes: VariantesPorAprobar[];
  bloqueos: BloqueoActivo[];
  nombres: Record<string, string>;
  puedeAprobar: boolean;
  puedeDesbloquear: boolean;
}) {
  const { numeros: n } = props;
  const respuestas = n.porModelo + n.porFaq + n.porFiltro + n.frenadasPorTope;
  const sinModelo = respuestas ? Math.round(((n.porFaq + n.porFiltro + n.frenadasPorTope) / respuestas) * 100) : 0;
  const marcadas = n.marcasBien + n.marcasMal;

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Últimos 7 días</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Numero titulo="Preguntas" valor={n.preguntas} nota={n.sinDato ? `${n.sinDato} sin dato en la base` : undefined} />
          <Numero titulo="Gasto del modelo" valor={usd(n.costoUsd)} nota={`${sinModelo}% contestadas sin modelo`} />
          <Numero
            titulo="Marcadas como bien"
            valor={marcadas ? `${Math.round((n.marcasBien / marcadas) * 100)}%` : "—"}
            nota={
              `${n.marcasBien} bien · ${n.marcasMal} mal` +
              (n.alumnosBien + n.alumnosMal ? ` · alumnos: ${n.alumnosBien} bien, ${n.alumnosMal} mal` : "")
            }
          />
          <Numero
            titulo="Para revisar"
            valor={n.pendientes}
            nota={n.inyecciones || n.bloqueosActivos ? `${n.inyecciones} intentos de inyección · ${n.bloqueosActivos} bloqueos` : undefined}
          />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Marcas para revisar ({props.items.length})</h2>
        {props.items.length === 0 && (
          <p className="text-muted-foreground text-sm">No hay marcas abiertas. Cuando alguien marque una respuesta como mal, aparece acá.</p>
        )}
        {props.items.map((item) => (
          <ItemMarca key={item.id} item={item} autor={item.usuarioId ? props.nombres[item.usuarioId] : undefined} />
        ))}
      </section>

      {props.puedeAprobar && <Aprobacion faqs={props.faqs} variantes={props.variantes} />}

      {props.puedeDesbloquear && props.bloqueos.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Bloqueos activos</h2>
          {props.bloqueos.map((b) => (
            <Bloqueo key={b.clave} bloqueo={b} nombre={b.usuarioId ? props.nombres[b.usuarioId] : undefined} />
          ))}
        </section>
      )}
    </div>
  );
}

function ItemMarca({ item, autor }: { item: ItemBandeja; autor?: string }) {
  const [abierto, setAbierto] = useState<"faq" | "prueba" | null>(null);
  const { pendiente, correr } = useAccion();
  const [tema, setTema] = useState<string>(() => adivinarTema(item.pregunta ?? ""));
  const [pregunta, setPregunta] = useState(item.pregunta ?? "");
  const [respuesta, setRespuesta] = useState(item.respuestaCorrecta ?? "");
  const [fuente, setFuente] = useState(item.fuente ?? "");
  const [noDebe, setNoDebe] = useState("");
  // Texto escrito a mano antes de ordenarlo, para poder volver a él.
  const [original, setOriginal] = useState<string | null>(null);
  const [ordenando, iniciarOrden] = useTransition();

  // Ordena la respuesta con el formato de Frevi (sin agregar ni sacar datos). Se
  // corre sola al abrir "Corregir con pregunta frecuente"; la persona la revisa
  // y la puede editar antes de proponerla.
  const ordenar = (texto: string) => {
    if (!texto.trim() || !pregunta.trim()) return;
    iniciarOrden(async () => {
      const r = await ordenarRespuesta({ pregunta, respuesta: texto });
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      setOriginal(texto);
      setRespuesta(r.respuesta);
    });
  };
  const abrirFaq = () => {
    const abrir = abierto !== "faq";
    setAbierto(abrir ? "faq" : null);
    if (abrir && original === null) ordenar(respuesta);
  };

  return (
    <article className="dark:bg-card flex flex-col gap-3 rounded-lg border bg-white p-4 text-sm shadow-sm">
      <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <span>{fecha(item.creadoEl)}</span>
        {autor && <span>Marcó: {autor}</span>}
        <span className="text-destructive font-medium">
          {item.tipoProblema ? TIPOS_PROBLEMA[item.tipoProblema] : item.resultado === "parcial" ? "Incompleta" : "Mal"}
        </span>
        {item.origen !== "modelo" && <span>Respondió sin modelo ({item.origen})</span>}
        {item.faqId && <span className="text-primary">Pregunta frecuente propuesta</span>}
        {item.pruebaId && <span className="text-primary">Sumada a pruebas</span>}
      </div>
      <div>
        <div className="text-muted-foreground text-xs">Pregunta</div>
        <div className="whitespace-pre-wrap">{item.pregunta ?? "—"}</div>
      </div>
      <div>
        <div className="text-muted-foreground text-xs">Respondió Frevi</div>
        <div className="bg-muted max-h-48 overflow-auto rounded-md px-3 py-2 whitespace-pre-wrap">
          <TextoFrevi texto={item.respuesta} />
        </div>
      </div>
      {(item.respuestaCorrecta || item.fuente) && (
        <div>
          <div className="text-muted-foreground text-xs">Corrección propuesta</div>
          {item.respuestaCorrecta && <div className="whitespace-pre-wrap">{item.respuestaCorrecta}</div>}
          {item.fuente && <div className="text-muted-foreground text-xs">Fuente: {item.fuente}</div>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={abierto === "faq" ? "secondary" : "outline"} onClick={abrirFaq}>
          Corregir con pregunta frecuente
        </Button>
        <Button size="sm" variant={abierto === "prueba" ? "secondary" : "outline"} onClick={() => setAbierto(abierto === "prueba" ? null : "prueba")}>
          Sumar a pruebas
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pendiente}
          onClick={() => correr(() => cerrarMarca(item.id, "resuelta"), "Marcada como resuelta.")}
        >
          Ya está resuelta
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pendiente}
          onClick={() => correr(() => cerrarMarca(item.id, "descartada"), "Marca descartada.")}
        >
          Descartar
        </Button>
      </div>

      {abierto && (
        <form
          className="flex flex-col gap-2 rounded-md border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (abierto === "faq") {
              correr(
                () => proponerPreguntaFrecuente({ feedbackId: item.id, tema, pregunta, respuesta, fuente }),
                "Pregunta frecuente propuesta. Falta que la apruebe un aprobador y publicar.",
                () => setAbierto(null),
              );
            } else {
              correr(
                () => sumarAPruebas({ feedbackId: item.id, tema, pregunta, debeDecir: respuesta, noDebe }),
                "Sumada al set de pruebas.",
                () => setAbierto(null),
              );
            }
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
            <span className="font-medium">{abierto === "faq" ? "Respuesta correcta" : "Qué tiene que decir la respuesta"}</span>
            <Textarea
              value={respuesta}
              onChange={(e) => setRespuesta(e.target.value)}
              rows={abierto === "faq" ? 7 : 4}
              maxLength={3000}
              required
              disabled={ordenando}
            />
          </label>
          {abierto === "faq" && (
            <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
              <span>
                {ordenando
                  ? "Ordenando la respuesta con el formato de Frevi…"
                  : original !== null
                    ? "Ordenada con el formato de Frevi, con los mismos datos. Revisala antes de proponerla."
                    : "Se ordena con el formato de Frevi antes de proponerla."}
              </span>
              {!ordenando && (
                <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => ordenar(original ?? respuesta)}>
                  {original !== null ? "Ordenar de nuevo" : "Ordenar"}
                </Button>
              )}
              {!ordenando && original !== null && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2"
                  onClick={() => {
                    setRespuesta(original);
                    setOriginal(null);
                  }}
                >
                  Volver a mi texto
                </Button>
              )}
            </div>
          )}
          {abierto === "faq" ? (
            <label className="flex flex-col gap-1">
              <span className="font-medium">Fuente</span>
              <Input value={fuente} onChange={(e) => setFuente(e.target.value)} maxLength={500} placeholder="Resolución, link oficial, área que lo confirmó" />
            </label>
          ) : (
            <label className="flex flex-col gap-1">
              <span className="font-medium">Qué NO tiene que pasar (opcional)</span>
              <Input value={noDebe} onChange={(e) => setNoDebe(e.target.value)} maxLength={1000} placeholder="Por ejemplo: dar una fecha sin decir de qué año" />
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setAbierto(null)}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={pendiente || ordenando}>
              {pendiente ? "Guardando…" : abierto === "faq" ? "Proponer" : "Sumar"}
            </Button>
          </div>
        </form>
      )}
    </article>
  );
}

function Aprobacion({ faqs, variantes }: { faqs: FaqPorAprobar[]; variantes: VariantesPorAprobar[] }) {
  const { pendiente, correr } = useAccion();
  const [nota, setNota] = useState("");
  const [frenado, setFrenado] = useState<string | null>(null);
  const publicarCon = (forzar: boolean) =>
    correr(
      async () => {
        const r = await publicarVersion(nota, forzar);
        if ("error" in r && "puedeForzar" in r && r.puedeForzar) setFrenado(r.error);
        return "error" in r ? { error: r.error } : { ok: true as const };
      },
      "Versión publicada.",
      () => {
        setNota("");
        setFrenado(null);
      },
    );

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-semibold">Preguntas frecuentes por aprobar ({faqs.length})</h2>
      {faqs.length === 0 && <p className="text-muted-foreground text-sm">No hay propuestas esperando.</p>}
      {faqs.map((f) => (
        <article key={f.id} className="dark:bg-card flex flex-col gap-2 rounded-lg border bg-white p-4 text-sm">
          <div className="text-muted-foreground text-xs">{f.tema}</div>
          <div className="font-medium">{f.pregunta}</div>
          <div className="whitespace-pre-wrap">{f.respuesta}</div>
          {f.fuente && <div className="text-muted-foreground text-xs">Fuente: {f.fuente}</div>}
          {!f.fuente && <div className="text-xs text-amber-600">Sin fuente: conviene sumarla antes de aprobar.</div>}
          <div className="flex justify-end">
            <Button
              size="sm"
              disabled={pendiente}
              onClick={() => correr(() => aprobarPreguntaFrecuente(f.id), "Aprobada. Va a estar en el chat después de publicar.")}
            >
              Aprobar
            </Button>
          </div>
        </article>
      ))}

      {variantes.length > 0 && (
        <>
          <h3 className="mt-2 font-medium">Variantes por aprobar ({variantes.length})</h3>
          <p className="text-muted-foreground text-sm">
            Formas en que preguntaron los estudiantes, sumadas desde el ranking de la semana. Al aprobarlas, esa forma
            exacta se contesta con la ficha sin usar el modelo (después de publicar).
          </p>
          {variantes.map((v) => (
            <article key={v.id} className="dark:bg-card flex flex-col gap-2 rounded-lg border bg-white p-4 text-sm">
              <div className="text-muted-foreground text-xs">
                {v.tema} · ficha {v.estado === "aprobada" ? "aprobada" : "en borrador"}
              </div>
              <div className="font-medium">{v.pregunta}</div>
              <ul className="list-disc pl-5">
                {v.propuestas.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pendiente}
                  onClick={() => correr(() => descartarVariantesFaq(v.id), "Variantes descartadas.")}
                >
                  Descartar
                </Button>
                <Button
                  size="sm"
                  disabled={pendiente}
                  onClick={() => correr(() => aprobarVariantesFaq(v.id), "Variantes aprobadas. Llegan al chat al publicar.")}
                >
                  Aprobar variantes
                </Button>
              </div>
            </article>
          ))}
        </>
      )}

      <div className="flex flex-col gap-2 rounded-lg border border-dashed p-4 text-sm">
        <div className="font-medium">Publicar una versión nueva</div>
        <p className="text-muted-foreground">
          Lleva al chat todo lo aprobado. Antes, corré las pruebas en la pestaña{" "}
          <Link href="/frevi/revision?vista=pruebas" className="underline">
            Pruebas
          </Link>
          : si alguna que pasaba ahora falla, no se publica salvo que lo pidas con una nota.
        </p>
        <div className="flex gap-2">
          <Input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} placeholder="Qué cambia (por ejemplo: fechas de mesas de febrero)" />
          <Button disabled={pendiente} onClick={() => publicarCon(false)}>
            Publicar
          </Button>
        </div>
        {frenado && (
          <div className="flex flex-col gap-2 rounded-md bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            <p>{frenado}</p>
            <div className="flex justify-end">
              <Button size="sm" variant="outline" disabled={pendiente || !nota.trim()} onClick={() => publicarCon(true)}>
                Publicar igual con esta nota
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Bloqueo({ bloqueo, nombre }: { bloqueo: BloqueoActivo; nombre?: string }) {
  const { pendiente, correr } = useAccion();
  return (
    <div className="flex items-center justify-between rounded-lg border p-3 text-sm">
      <span>
        {nombre ?? (bloqueo.usuarioId ? "Usuario" : "Alumno del chat público")} · {bloqueo.motivo} · hasta {fecha(bloqueo.hasta)}
      </span>
      <Button size="sm" variant="outline" disabled={pendiente} onClick={() => correr(() => levantarBloqueo(bloqueo.clave), "Bloqueo levantado.")}>
        Levantar
      </Button>
    </div>
  );
}
