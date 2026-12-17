"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { TextoFrevi } from "@/lib/frevi/formato";
import type { FilaResultadoCorrida, VistaPruebas } from "@/lib/frevi/corridas";
import { cambiarPruebaActiva } from "../actions";
import { fecha, useAccion } from "./revision-cliente";

// Pestaña Pruebas: corre el set de pruebas sobre lo aprobado (lo que se
// publicaría) y muestra cómo le fue a cada una. Lo que falla o hay que revisar
// va primero, y se marca lo que pasaba en la corrida anterior y ahora falla:
// eso frena la publicación.

const ETIQUETA = { pasa: "Pasa", falla: "Falla", revisar: "Revisar" } as const;
const COLOR = {
  pasa: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100",
  falla: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-100",
  revisar: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
} as const;

export function PruebasCliente({ vista, puedeCorrer }: { vista: VistaPruebas; puedeCorrer: boolean }) {
  const router = useRouter();
  const [arrancando, iniciar] = useTransition();
  const { corrida } = vista;
  const enMarcha = corrida?.estado === "corriendo";

  // Mientras corre, la pantalla se refresca sola para mostrar el avance.
  useEffect(() => {
    if (!enMarcha) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [enMarcha, router]);

  const correr = () =>
    iniciar(async () => {
      const r = await fetch("/api/frevi/pruebas", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const datos = (await r.json().catch(() => ({}))) as { error?: string; total?: number };
      if (!r.ok) toast.error(datos.error ?? "No se pudieron correr las pruebas.");
      else toast.success(`Corriendo ${datos.total} pruebas. Tarda unos minutos.`);
      router.refresh();
    });

  const r = corrida?.resumen as { pasan?: number; fallan?: number; revisar?: number; costo_usd?: number } | null;
  return (
    <section className="flex flex-col gap-4">
      <div className="dark:bg-card flex flex-col gap-2 rounded-lg border bg-white p-4 text-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-medium">Pruebas sobre lo aprobado</div>
            <p className="text-muted-foreground">
              {vista.activas} pruebas activas. Cada ficha aprobada suma la suya. Una corrida cuesta unos centavos de dólar.
            </p>
          </div>
          {puedeCorrer && (
            <Button disabled={arrancando || enMarcha} onClick={correr}>
              {enMarcha ? "Corriendo…" : "Correr pruebas"}
            </Button>
          )}
        </div>
        {!corrida && <p className="text-muted-foreground">Todavía no se corrieron desde acá.</p>}
        {corrida && (
          <>
            {enMarcha && (
              <div className="flex flex-col gap-1">
                <div className="bg-muted h-2 overflow-hidden rounded-full">
                  <div
                    className="bg-primary h-full transition-all"
                    style={{ width: `${Math.round((100 * corrida.hechas) / Math.max(corrida.total ?? 1, 1))}%` }}
                  />
                </div>
                <span className="text-muted-foreground text-xs">
                  {corrida.hechas} de {corrida.total} · empezó {fecha(corrida.creadoEl)}
                </span>
              </div>
            )}
            {corrida.estado === "terminada" && r && (
              <p>
                Última corrida {fecha(corrida.terminadoEl ?? corrida.creadoEl)}: {r.pasan} pasan, {r.fallan} fallan, {r.revisar} para revisar
                {typeof r.costo_usd === "number" ? ` · US$ ${r.costo_usd.toFixed(3)}` : ""}.
              </p>
            )}
            {(corrida.estado === "error" || corrida.estado === "cortada") && (
              <p className="text-red-700 dark:text-red-300">
                La última corrida no terminó{corrida.error ? `: ${corrida.error}` : "."} Volvé a correrlas.
              </p>
            )}
            {vista.desactualizada && (
              <p className="rounded-md bg-amber-50 p-2 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                Lo aprobado cambió desde esta corrida. Volvé a correrlas antes de publicar.
              </p>
            )}
            {vista.regresiones.length > 0 && (
              <p className="rounded-md bg-red-50 p-2 text-red-900 dark:bg-red-950 dark:text-red-100">
                Pasaban y ahora fallan: {vista.regresiones.join(", ")}. Así no se publica, salvo con una nota.
              </p>
            )}
          </>
        )}
      </div>

      {vista.resultados.length > 0 && (
        <ul className="flex flex-col gap-2">
          {vista.resultados.map((f) => (
            <Resultado key={f.pruebaId} fila={f} />
          ))}
        </ul>
      )}

      {vista.inactivas.length > 0 && (
        <details className="text-sm">
          <summary className="text-muted-foreground cursor-pointer">Pruebas desactivadas ({vista.inactivas.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {vista.inactivas.map((p) => (
              <Inactiva key={p.id} id={p.id} codigo={p.codigo} pregunta={p.pregunta} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Resultado({ fila: f }: { fila: FilaResultadoCorrida }) {
  const { pendiente, correr } = useAccion();
  const [abierto, setAbierto] = useState(f.veredicto !== "pasa");
  return (
    <li className="dark:bg-card flex flex-col gap-2 rounded-lg border bg-white p-3 text-sm">
      <button type="button" className="flex items-start gap-2 text-left" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
        <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${COLOR[f.veredicto]}`}>{ETIQUETA[f.veredicto]}</span>
        <span className="text-muted-foreground shrink-0 font-mono text-xs leading-5">{f.codigo}</span>
        <span className="font-medium">{f.pregunta}</span>
        {f.regresion && <span className="ml-auto shrink-0 text-xs text-red-700 dark:text-red-300">antes pasaba</span>}
      </button>
      {abierto && (
        <div className="flex flex-col gap-2 pl-1">
          {f.nota && <p className="text-muted-foreground">{f.nota}</p>}
          <div className="text-muted-foreground text-xs">Debe decir</div>
          <p className="whitespace-pre-line">{f.debeDecir}</p>
          <div className="text-muted-foreground text-xs">Respondió</div>
          <div className="bg-muted/40 rounded-md p-2">
            <TextoFrevi texto={f.respuesta || "(sin respuesta)"} />
          </div>
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="ghost"
              disabled={pendiente}
              onClick={() => correr(() => cambiarPruebaActiva(f.pruebaId, false), "Prueba desactivada.")}
            >
              Desactivar prueba
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function Inactiva({ id, codigo, pregunta }: { id: string; codigo: string; pregunta: string }) {
  const { pendiente, correr } = useAccion();
  return (
    <li className="flex items-center justify-between gap-2 rounded-lg border p-2">
      <span>
        <span className="text-muted-foreground font-mono text-xs">{codigo}</span> {pregunta}
      </span>
      <Button size="sm" variant="outline" disabled={pendiente} onClick={() => correr(() => cambiarPruebaActiva(id, true), "Prueba activada.")}>
        Activar
      </Button>
    </li>
  );
}
