"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, ChevronRight, MapPin, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { mensajeDeError } from "@/lib/errores";
import { nombreCompleto } from "@/lib/becas/tipos";
import { guardarActividad } from "./asistencia-actions";
import { ActividadDialog } from "./actividad-dialog";
import type { DatosBecas } from "./becas-cliente";

function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

export function ActividadesTab({
  anio,
  actividades,
  asistenciasPorEstudiante,
  estudiantes,
  asignaciones,
  programas,
  puedeEditar,
}: DatosBecas) {
  const router = useRouter();
  const [creando, setCreando] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [, startTransition] = useTransition();

  // Resumen para certificar: becados activos del año (y cualquiera que haya
  // ido aunque no tenga beca cargada este año), de menos a más asistencias.
  const resumen = useMemo(() => {
    const programaPorId = new Map(programas.map((p) => [p.id, p.nombre]));
    const becasDe = new Map<string, string[]>();
    for (const a of asignaciones) {
      if (a.estado !== "activa") continue;
      const lista = becasDe.get(a.estudiante_id) ?? [];
      lista.push(programaPorId.get(a.programa_id) ?? "");
      becasDe.set(a.estudiante_id, lista);
    }
    return estudiantes
      .filter((e) => becasDe.has(e.id) || asistenciasPorEstudiante[e.id])
      .map((e) => ({
        estudiante: e,
        becas: becasDe.get(e.id) ?? [],
        cantidad: asistenciasPorEstudiante[e.id] ?? 0,
      }))
      .sort(
        (x, y) =>
          x.cantidad - y.cantidad ||
          nombreCompleto(x.estudiante).localeCompare(nombreCompleto(y.estudiante), "es"),
      );
  }, [estudiantes, asignaciones, programas, asistenciasPorEstudiante]);

  const q = busqueda.trim().toLowerCase();
  const resumenFiltrado = q
    ? resumen.filter(
        (r) => nombreCompleto(r.estudiante).toLowerCase().includes(q) || r.estudiante.dni.includes(q),
      )
    : resumen;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          Los becados dan el presente desde el celular en <span className="font-medium">/asistencia</span>{" "}
          con su DNI, el código que se dice en la actividad y su ubicación.
        </p>
        {puedeEditar && (
          <Button size="sm" onClick={() => setCreando(true)}>
            <CalendarPlus className="size-4" />
            Nueva actividad
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {actividades.length === 0 ? (
            <p className="text-muted-foreground px-4 py-10 text-center text-sm">
              No hay actividades cargadas en {anio}.
            </p>
          ) : (
            <ul className="divide-y">
              {actividades.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/becas/actividades/${a.id}`}
                    className="hover:bg-muted/50 flex items-center gap-3 px-4 py-3 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{a.nombre}</p>
                      <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
                        <span>{fechaCorta(a.fecha)}</span>
                        {a.lugar && (
                          <span className="flex items-center gap-0.5">
                            <MapPin className="size-3" />
                            {a.lugar}
                          </span>
                        )}
                      </p>
                    </div>
                    <span className="text-muted-foreground flex items-center gap-1 text-sm">
                      <Users className="size-4" />
                      {a.presentes}
                    </span>
                    <ChevronRight className="text-muted-foreground size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {resumen.length > 0 && actividades.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Asistencias por estudiante en {anio}</h2>
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre o DNI"
              className="h-9 w-60"
            />
          </div>
          <Card>
            <CardContent className="max-h-[480px] overflow-y-auto p-0">
              <table className="w-full text-sm">
                <thead className="bg-card sticky top-0">
                  <tr className="text-muted-foreground border-b text-left text-xs">
                    <th className="px-3 py-2 font-medium">Estudiante</th>
                    <th className="px-3 py-2 font-medium">Beca</th>
                    <th className="px-3 py-2 text-right font-medium">Asistencias</th>
                  </tr>
                </thead>
                <tbody>
                  {resumenFiltrado.map((r) => (
                    <tr key={r.estudiante.id} className="border-b last:border-0">
                      <td className="px-3 py-1.5">
                        {nombreCompleto(r.estudiante)}
                        <span className="text-muted-foreground ml-2 text-xs">{r.estudiante.dni}</span>
                      </td>
                      <td className="text-muted-foreground px-3 py-1.5 text-xs">
                        {r.becas.join(", ") || "—"}
                      </td>
                      <td className="px-3 py-1.5 text-right font-medium tabular-nums">
                        {r.cantidad} / {actividades.length}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {creando && (
        <ActividadDialog
          fechaInicial={new Date().toLocaleDateString("en-CA")}
          onClose={() => setCreando(false)}
          onGuardar={(data) =>
            new Promise<void>((resolve) => {
              startTransition(async () => {
                try {
                  const r = await guardarActividad(null, data);
                  if ("error" in r) toast.error(r.error);
                  else {
                    setCreando(false);
                    router.push(`/becas/actividades/${r.id}`);
                  }
                } catch (err) {
                  toast.error(mensajeDeError(err, "No se pudo crear la actividad."));
                }
                resolve();
              });
            })
          }
        />
      )}
    </div>
  );
}
