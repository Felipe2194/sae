"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, LoaderCircle, TriangleAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Selector } from "@/components/features/selector";
import { mensajeDeError } from "@/lib/errores";
import { cn } from "@/lib/utils";
import type { DatosEdicion } from "@/lib/seminario/cargar";
import { condicionMateria, type NotaRegla } from "@/lib/seminario/regla";
import {
  CLASE_CONDICION,
  LABEL_CONDICION,
  formatoNota,
  interpretarCelda,
  textoNota,
} from "@/lib/seminario/tipos";
import { guardarNota } from "./actions";

type EstadoCelda = "guardando" | "ok" | "error";
const clave = (insc: string, ev: string) => `${insc}:${ev}`;

// Grilla de una materia en una comisión: una fila por ingresante y una
// columna por evaluación. Cada celda se guarda sola al salir de ella (o con
// Enter, que baja a la fila siguiente como en una planilla).
export function NotasTab({
  datos,
  puedeEditar,
  misAsignaciones,
}: {
  datos: DatosEdicion;
  puedeEditar: boolean;
  misAsignaciones: { comision_id: string; materia_id: string }[];
}) {
  const { materias, comisiones, evaluaciones, inscripciones, edicion } = datos;

  // Un profe sin permiso del módulo solo elige entre lo que tiene asignado.
  const combinaciones = useMemo(() => {
    const lista = puedeEditar
      ? comisiones.flatMap((c) => materias.map((m) => ({ comision_id: c.id, materia_id: m.id })))
      : misAsignaciones.filter(
          (a) => comisiones.some((c) => c.id === a.comision_id) && materias.some((m) => m.id === a.materia_id),
        );
    return lista;
  }, [puedeEditar, comisiones, materias, misAsignaciones]);

  const materiasDisponibles = materias.filter((m) => combinaciones.some((c) => c.materia_id === m.id));
  const [materiaId, setMateriaId] = useState(materiasDisponibles[0]?.id ?? "");
  const comisionesDisponibles = comisiones.filter((c) =>
    combinaciones.some((x) => x.comision_id === c.id && x.materia_id === materiaId),
  );
  const [comisionElegida, setComisionId] = useState(comisionesDisponibles[0]?.id ?? "");
  const comisionId = comisionesDisponibles.some((c) => c.id === comisionElegida)
    ? comisionElegida
    : (comisionesDisponibles[0]?.id ?? "");

  const puedeCargar =
    puedeEditar || misAsignaciones.some((a) => a.comision_id === comisionId && a.materia_id === materiaId);

  const evs = evaluaciones.filter((e) => e.materia_id === materiaId);
  const filas = inscripciones.filter((i) => i.comision_id === comisionId && i.estado !== "baja");

  // Notas en memoria: lo que vino del servidor más lo que se fue guardando.
  const [notas, setNotas] = useState(() => {
    const m = new Map<string, NotaRegla>();
    for (const n of datos.notas) m.set(clave(n.inscripcion_id, n.evaluacion_id), { valor: n.valor, ausente: n.ausente });
    return m;
  });
  const [borradores, setBorradores] = useState<Map<string, string>>(new Map());
  const [estados, setEstados] = useState<Map<string, EstadoCelda>>(new Map());

  function marcar(k: string, e: EstadoCelda | null) {
    setEstados((prev) => {
      const sig = new Map(prev);
      if (e) sig.set(k, e);
      else sig.delete(k);
      return sig;
    });
  }

  async function guardar(inscId: string, evId: string) {
    const k = clave(inscId, evId);
    const texto = borradores.get(k);
    if (texto === undefined) return;
    const nueva = interpretarCelda(texto);
    if (nueva === "invalida") {
      marcar(k, "error");
      toast.error("La nota va de 0 a 10 (o A si estuvo ausente).");
      return;
    }
    const actual = notas.get(k);
    const igual =
      (nueva === null && (!actual || (actual.valor === null && !actual.ausente))) ||
      (nueva !== null && actual && nueva.valor === actual.valor && nueva.ausente === actual.ausente);
    setBorradores((prev) => {
      const sig = new Map(prev);
      sig.delete(k);
      return sig;
    });
    if (igual) return;

    marcar(k, "guardando");
    setNotas((prev) => new Map(prev).set(k, nueva ?? { valor: null, ausente: false }));
    try {
      const r = await guardarNota(inscId, evId, nueva?.valor ?? null, nueva?.ausente ?? false);
      if ("error" in r) throw new Error(r.error);
      marcar(k, "ok");
      setTimeout(() => marcar(k, null), 1500);
    } catch (e) {
      // Vuelve a lo que había: la grilla nunca muestra algo que no se guardó.
      setNotas((prev) => {
        const sig = new Map(prev);
        if (actual) sig.set(k, actual);
        else sig.delete(k);
        return sig;
      });
      marcar(k, "error");
      toast.error(mensajeDeError(e, "No se pudo guardar la nota."));
    }
  }

  if (combinaciones.length === 0) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-10 text-center text-sm">
          {puedeEditar
            ? "Agregá comisiones y materias en Configuración para empezar a cargar notas."
            : "Todavía no tenés comisiones asignadas en esta edición. Pedile a quien coordina el seminario que te asigne."}
        </CardContent>
      </Card>
    );
  }

  const aprobados = filas.filter(
    (i) => condicionMateria(evs, notasDe(i.id), edicion.regla).condicion === "aprobado",
  ).length;

  function notasDe(inscId: string): Map<string, NotaRegla> {
    const m = new Map<string, NotaRegla>();
    for (const e of evs) {
      const n = notas.get(clave(inscId, e.id));
      if (n && (n.valor !== null || n.ausente)) m.set(e.id, n);
    }
    return m;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Selector
          ariaLabel="Materia"
          className="w-56"
          value={materiaId}
          onChange={setMateriaId}
          opciones={materiasDisponibles.map((m) => ({ value: m.id, label: m.nombre }))}
        />
        <Selector
          ariaLabel="Comisión"
          className="w-44"
          value={comisionId}
          onChange={setComisionId}
          opciones={comisionesDisponibles.map((c) => ({ value: c.id, label: c.nombre }))}
        />
        <p className="text-muted-foreground text-sm">
          {filas.length} ingresante{filas.length !== 1 ? "s" : ""} · {aprobados} aprobado{aprobados !== 1 ? "s" : ""} ·
          aprueba con {formatoNota(edicion.regla.nota_minima)}
          {edicion.regla.combinacion === "promedio" ? " de promedio" : " en cada parcial"}
        </p>
      </div>

      {!puedeCargar && (
        <p className="text-muted-foreground text-sm">Solo lectura: no sos docente de esta comisión y materia.</p>
      )}

      {evs.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-8 text-center text-sm">
            Esta materia no tiene evaluaciones en esta edición. Se agregan en Configuración.
          </CardContent>
        </Card>
      ) : filas.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-8 text-center text-sm">
            No hay ingresantes en esta comisión.
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
              <tr>
                <th className="bg-muted sticky left-0 z-10 px-3 py-2 font-medium">Ingresante</th>
                {evs.map((e) => (
                  <th key={e.id} className="px-2 py-2 text-center font-medium whitespace-nowrap">
                    {e.nombre}
                  </th>
                ))}
                <th className="px-3 py-2 font-medium">Condición</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((i, fila) => {
                const r = condicionMateria(evs, notasDe(i.id), edicion.regla);
                return (
                  <tr key={i.id} className="border-t">
                    <td className="bg-card sticky left-0 z-10 px-3 py-1.5 whitespace-nowrap">
                      <span className="font-medium">{i.apellido}</span>
                      {i.nombre && <span>, {i.nombre}</span>}
                      <span className="text-muted-foreground ml-2 text-xs">{i.dni}</span>
                    </td>
                    {evs.map((e, col) => {
                      const k = clave(i.id, e.id);
                      const est = estados.get(k);
                      return (
                        <td key={e.id} className="px-2 py-1 text-center">
                          <div className="relative mx-auto w-16">
                            <input
                              data-celda={`${fila}:${col}`}
                              aria-label={`${e.nombre} de ${i.apellido}`}
                              disabled={!puedeCargar}
                              inputMode="decimal"
                              value={borradores.get(k) ?? textoNota(notas.get(k))}
                              onChange={(ev) => setBorradores((prev) => new Map(prev).set(k, ev.target.value))}
                              onBlur={() => guardar(i.id, e.id)}
                              onKeyDown={(ev) => {
                                if (ev.key === "Enter") {
                                  ev.preventDefault();
                                  const sig = document.querySelector<HTMLInputElement>(
                                    `[data-celda="${fila + 1}:${col}"]`,
                                  );
                                  if (sig) sig.focus();
                                  else (ev.target as HTMLInputElement).blur();
                                }
                                if (ev.key === "Escape") {
                                  setBorradores((prev) => {
                                    const s = new Map(prev);
                                    s.delete(k);
                                    return s;
                                  });
                                }
                              }}
                              className={cn(
                                "border-input bg-background focus-visible:ring-ring h-8 w-full rounded-md border px-2 text-center tabular-nums outline-none focus-visible:ring-2 disabled:opacity-70",
                                est === "error" && "border-destructive",
                              )}
                            />
                            {est === "guardando" && (
                              <LoaderCircle className="text-muted-foreground absolute top-2 -right-5 size-4 animate-spin" />
                            )}
                            {est === "ok" && <Check className="absolute top-2 -right-5 size-4 text-emerald-600" />}
                            {est === "error" && (
                              <TriangleAlert className="text-destructive absolute top-2 -right-5 size-4" />
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td className="px-3 py-1.5 whitespace-nowrap">
                      <span className={cn("rounded-md border px-2 py-0.5 text-xs font-medium", CLASE_CONDICION[r.condicion])}>
                        {LABEL_CONDICION[r.condicion]}
                        {r.nota !== null && ` · ${formatoNota(r.nota)}`}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-muted-foreground text-xs">
        Escribí la nota y pasá a la siguiente con Enter o Tab. &quot;A&quot; = ausente. Cada cambio queda registrado con
        quién y cuándo.
      </p>
    </div>
  );
}
