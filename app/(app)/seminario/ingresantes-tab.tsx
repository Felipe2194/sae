"use client";

import { useMemo, useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/features/selector";
import { cn } from "@/lib/utils";
import type { DatosEdicion } from "@/lib/seminario/cargar";
import {
  CLASE_CONDICION,
  ESTADOS_INSCRIPCION,
  LABEL_CONDICION,
  condicionesDe,
  formatoNota,
  indexarNotas,
  todasAprobadas,
  type Inscripcion,
} from "@/lib/seminario/tipos";
import { InscripcionDialog } from "./inscripcion-dialog";

const TODAS = "_";
const PAGINA = 200;

const sinAcentos = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

export function IngresantesTab({ datos, puedeEditar }: { datos: DatosEdicion; puedeEditar: boolean }) {
  const { materias, evaluaciones, inscripciones, comisiones, tipos, edicion } = datos;
  const [texto, setTexto] = useState("");
  const [comision, setComision] = useState(TODAS);
  const [resultado, setResultado] = useState(TODAS);
  const [estado, setEstado] = useState("activos");
  const [mostrar, setMostrar] = useState(PAGINA);
  const [abierta, setAbierta] = useState<Inscripcion | "nueva" | null>(null);

  const condiciones = useMemo(() => {
    const porInsc = indexarNotas(datos.notas);
    return new Map(
      inscripciones.map((i) => [i.id, condicionesDe(porInsc.get(i.id), materias, evaluaciones, edicion.regla)]),
    );
  }, [datos.notas, inscripciones, materias, evaluaciones, edicion.regla]);

  const filtradas = useMemo(() => {
    const t = sinAcentos(texto.trim());
    return inscripciones.filter((i) => {
      if (t && !sinAcentos(`${i.apellido} ${i.nombre} ${i.dni} ${i.email ?? ""} ${i.legajo ?? ""}`).includes(t)) return false;
      if (comision === "sin" ? i.comision_id !== null : comision !== TODAS && i.comision_id !== comision) return false;
      if (estado === "anuladas") {
        if (!i.anulada_en) return false;
      } else if (i.anulada_en) return false;
      else if (estado === "activos" || estado === "sin_autogestion") {
        if (i.estado === "baja") return false;
        if (estado === "sin_autogestion" && i.autogestion_creada) return false;
      } else if (estado !== TODAS && i.estado !== estado) return false;
      const c = condiciones.get(i.id)!;
      if (resultado === "aprobados" && !todasAprobadas(c)) return false;
      if (resultado === "desaprobados" && !Object.values(c).some((x) => x.condicion === "desaprobado")) return false;
      if (resultado === "en_curso" && !Object.values(c).some((x) => x.condicion === "pendiente")) return false;
      return true;
    });
  }, [inscripciones, texto, comision, estado, resultado, condiciones]);

  const vigentes = inscripciones.filter((i) => !i.anulada_en).length;
  const nombreComision = (id: string | null) => comisiones.find((c) => c.id === id)?.nombre ?? "—";
  const nombreTipo = (id: string | null) => tipos.find((t) => t.id === id)?.nombre ?? "—";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
          <Input
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setMostrar(PAGINA);
            }}
            placeholder="Buscar por nombre, DNI o mail"
            className="h-9 pl-8"
            aria-label="Buscar ingresante"
          />
        </div>
        <Selector
          ariaLabel="Comisión"
          className="w-40"
          value={comision}
          onChange={setComision}
          opciones={[
            { value: TODAS, label: "Todas las comisiones" },
            ...comisiones.map((c) => ({ value: c.id, label: c.nombre })),
            { value: "sin", label: "Sin comisión" },
          ]}
        />
        <Selector
          ariaLabel="Estado"
          className="w-44"
          value={estado}
          onChange={setEstado}
          opciones={[
            { value: "activos", label: "Sin las bajas" },
            ...ESTADOS_INSCRIPCION.map((e) => ({ value: e.value, label: e.label })),
            { value: "sin_autogestion", label: "Sin autogestión" },
            { value: TODAS, label: "Todos" },
            { value: "anuladas", label: "Anuladas" },
          ]}
        />
        <Selector
          ariaLabel="Resultado"
          className="w-44"
          value={resultado}
          onChange={setResultado}
          opciones={[
            { value: TODAS, label: "Cualquier resultado" },
            { value: "aprobados", label: "Aprobaron todo" },
            { value: "desaprobados", label: "Con alguna desaprobada" },
            { value: "en_curso", label: "Con notas pendientes" },
          ]}
        />
        {puedeEditar && (
          <Button size="sm" className="h-9 sm:ml-auto" onClick={() => setAbierta("nueva")}>
            <Plus className="size-4" />
            Nuevo ingresante
          </Button>
        )}
      </div>

      <p className="text-muted-foreground text-sm">
        {filtradas.length} de {vigentes} ingresante{vigentes !== 1 ? "s" : ""}
      </p>

      {filtradas.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-10 text-center text-sm">
            {vigentes === 0
              ? "Todavía no hay ingresantes. Cargalos de a uno o importá el Excel."
              : "Ningún ingresante coincide con los filtros."}
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
              <tr>
                <th className="bg-muted sticky left-0 z-10 px-3 py-2 font-medium">Ingresante</th>
                <th className="px-3 py-2 font-medium">DNI</th>
                <th className="px-3 py-2 font-medium">Comisión</th>
                <th className="px-3 py-2 font-medium">Tipo</th>
                <th className="px-3 py-2 text-center font-medium">Autogestión</th>
                {materias.map((m) => (
                  <th key={m.id} className="px-3 py-2 font-medium whitespace-nowrap">
                    {m.nombre}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtradas.slice(0, mostrar).map((i) => {
                const c = condiciones.get(i.id)!;
                return (
                  <tr
                    key={i.id}
                    className="hover:bg-muted/40 cursor-pointer border-t"
                    onClick={() => setAbierta(i)}
                  >
                    <td className="bg-card sticky left-0 z-10 px-3 py-2 whitespace-nowrap">
                      <button type="button" className="text-left hover:underline" onClick={() => setAbierta(i)}>
                        <span className="font-medium">{i.apellido}</span>
                        {i.nombre && <span>, {i.nombre}</span>}
                      </button>
                      {i.estado !== "inscripto" && (
                        <span className="text-muted-foreground ml-2 text-xs">
                          {ESTADOS_INSCRIPCION.find((e) => e.value === i.estado)?.label}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{i.dni}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{nombreComision(i.comision_id)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{nombreTipo(i.tipo_id)}</td>
                    <td className="px-3 py-2 text-center">
                      {i.autogestion_creada ? (
                        <Check className="mx-auto size-4 text-emerald-600" aria-label="Creada" />
                      ) : (
                        <span className="text-muted-foreground text-xs">No</span>
                      )}
                    </td>
                    {materias.map((m) => {
                      const r = c[m.id];
                      return (
                        <td key={m.id} className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={cn("rounded-md border px-2 py-0.5 text-xs font-medium", CLASE_CONDICION[r.condicion])}
                          >
                            {LABEL_CONDICION[r.condicion]}
                            {r.nota !== null && ` · ${formatoNota(r.nota)}`}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {filtradas.length > mostrar && (
        <Button variant="outline" size="sm" className="self-center" onClick={() => setMostrar((m) => m + PAGINA)}>
          Mostrar {Math.min(PAGINA, filtradas.length - mostrar)} más
        </Button>
      )}

      {abierta && (
        <InscripcionDialog
          datos={datos}
          inscripcion={abierta === "nueva" ? null : abierta}
          condiciones={abierta === "nueva" ? null : condiciones.get(abierta.id)!}
          puedeEditar={puedeEditar}
          onClose={() => setAbierta(null)}
        />
      )}
    </div>
  );
}
