"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Selector } from "@/components/features/selector";
import { mensajeDeError } from "@/lib/errores";
import type { DatosEdicion } from "@/lib/seminario/cargar";
import type { Regla } from "@/lib/seminario/regla";
import type { Materia } from "@/lib/seminario/tipos";
import {
  actualizarEdicion,
  asignarDocente,
  cambiarActivoCatalogo,
  crearCatalogo,
  crearComision,
  crearEvaluacion,
  renombrarComision,
  renombrarEvaluacion,
} from "./actions";

type Res = { error: string } | { ok: true };
const AGREGAR = "_";

function useAccion() {
  const [isPending, startTransition] = useTransition();
  function correr(fn: () => Promise<Res>, exito?: string, despues?: () => void) {
    startTransition(async () => {
      try {
        const r = await fn();
        if ("error" in r) toast.error(r.error);
        else {
          if (exito) toast.success(exito);
          despues?.();
        }
      } catch (e) {
        toast.error(mensajeDeError(e, "No se pudo guardar."));
      }
    });
  }
  return [isPending, correr] as const;
}

// Texto que se guarda al salir del campo (renombrar).
function CampoRenombrable({
  valor,
  onGuardar,
  ariaLabel,
  className,
}: {
  valor: string;
  onGuardar: (v: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const [texto, setTexto] = useState(valor);
  return (
    <Input
      aria-label={ariaLabel}
      className={className ?? "h-8"}
      value={texto}
      maxLength={80}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => {
        if (texto.trim() && texto.trim() !== valor) onGuardar(texto.trim());
        else setTexto(valor);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

export function ConfiguracionTab({
  datos,
  usuarios,
  todasMaterias,
}: {
  datos: DatosEdicion;
  usuarios: { id: string; nombre: string }[];
  todasMaterias: Materia[];
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <EdicionCard datos={datos} />
      <ComisionesCard datos={datos} usuarios={usuarios} />
      <EvaluacionesCard datos={datos} />
      <CatalogosCard datos={datos} todasMaterias={todasMaterias} />
    </div>
  );
}

function EdicionCard({ datos }: { datos: DatosEdicion }) {
  const { edicion } = datos;
  const [nombre, setNombre] = useState(edicion.nombre);
  const [activa, setActiva] = useState(edicion.activa);
  const [regla, setRegla] = useState<Regla>(edicion.regla);
  const [minima, setMinima] = useState(String(edicion.regla.nota_minima).replace(".", ","));
  const [isPending, correr] = useAccion();

  const minimaNum = Number(minima.replace(",", "."));
  const minimaOk = minima.trim() !== "" && Number.isFinite(minimaNum) && minimaNum >= 0 && minimaNum <= 10;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Edición y regla de aprobación</CardTitle>
        <CardDescription>
          La condición de cada materia se calcula con esta regla: si se cambia, se recalcula para todos.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="cfg-nombre">Nombre</Label>
          <Input id="cfg-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1.5">
            <Label htmlFor="cfg-minima">Nota para aprobar</Label>
            <Input id="cfg-minima" inputMode="decimal" value={minima} onChange={(e) => setMinima(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label>Se aprueba con</Label>
            <Selector
              ariaLabel="Cómo se combinan los parciales"
              value={regla.combinacion}
              onChange={(v) => setRegla((r) => ({ ...r, combinacion: v as Regla["combinacion"] }))}
              opciones={[
                { value: "todos", label: "Cada parcial" },
                { value: "promedio", label: "El promedio" },
              ]}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>El recuperatorio</Label>
            <Selector
              ariaLabel="Qué hace el recuperatorio"
              value={regla.recuperatorio}
              onChange={(v) => setRegla((r) => ({ ...r, recuperatorio: v as Regla["recuperatorio"] }))}
              opciones={[
                { value: "reemplaza", label: "Reemplaza la nota" },
                { value: "mejor", label: "Vale la mejor" },
              ]}
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={activa} onCheckedChange={(v) => setActiva(!!v)} />
          Edición en curso (los profes la ven y es la que usan los mails de Seminario)
        </label>
        <Button
          className="justify-self-start"
          disabled={isPending || !nombre.trim() || !minimaOk}
          onClick={() =>
            correr(
              () => actualizarEdicion(edicion.id, { nombre, activa, regla: { ...regla, nota_minima: minimaNum } }),
              "Guardado.",
            )
          }
        >
          {isPending ? "Guardando…" : "Guardar"}
        </Button>
      </CardContent>
    </Card>
  );
}

function ComisionesCard({ datos, usuarios }: { datos: DatosEdicion; usuarios: { id: string; nombre: string }[] }) {
  const { comisiones, materias, docentes, edicion } = datos;
  const [nueva, setNueva] = useState("");
  const [isPending, correr] = useAccion();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Comisiones y docentes</CardTitle>
        <CardDescription>
          Cada docente ve y carga solo las notas de su materia en sus comisiones. No hace falta darle
          permiso del módulo.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {comisiones.map((c) => (
          <div key={c.id} className="grid gap-2 rounded-lg border p-3">
            <CampoRenombrable
              ariaLabel="Nombre de la comisión"
              className="h-8 font-medium"
              valor={c.nombre}
              onGuardar={(v) => correr(() => renombrarComision(c.id, v), "Comisión renombrada.")}
            />
            {materias.map((m) => {
              const asignados = docentes.filter((d) => d.comision_id === c.id && d.materia_id === m.id);
              const libres = usuarios.filter((u) => !asignados.some((a) => a.usuario_id === u.id));
              return (
                <div key={m.id} className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className="text-muted-foreground w-40 shrink-0 truncate">{m.nombre}</span>
                  {asignados.map((a) => (
                    <span key={a.usuario_id} className="bg-muted inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs">
                      {a.nombre}
                      <button
                        type="button"
                        aria-label={`Quitar a ${a.nombre}`}
                        className="hover:text-destructive"
                        disabled={isPending}
                        onClick={() => correr(() => asignarDocente(c.id, m.id, a.usuario_id, false))}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                  {libres.length > 0 && (
                    <Selector
                      ariaLabel={`Agregar docente de ${m.nombre}`}
                      className="h-7 w-36 text-xs"
                      disabled={isPending}
                      value={AGREGAR}
                      onChange={(v) => v !== AGREGAR && correr(() => asignarDocente(c.id, m.id, v, true))}
                      opciones={[{ value: AGREGAR, label: "+ Docente" }, ...libres.map((u) => ({ value: u.id, label: u.nombre }))]}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ))}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            correr(() => crearComision(edicion.id, nueva), "Comisión agregada.", () => setNueva(""));
          }}
        >
          <Input
            aria-label="Nueva comisión"
            placeholder={`Comisión ${comisiones.length + 1}`}
            value={nueva}
            onChange={(e) => setNueva(e.target.value)}
            maxLength={80}
            className="h-9"
          />
          <Button type="submit" size="sm" className="h-9" disabled={isPending || !nueva.trim()}>
            <Plus className="size-4" />
            Agregar
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function EvaluacionesCard({ datos }: { datos: DatosEdicion }) {
  const { materias, evaluaciones, edicion } = datos;
  const [isPending, correr] = useAccion();
  const [nuevas, setNuevas] = useState<Record<string, { nombre: string; recupera: string }>>({});

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Evaluaciones</CardTitle>
        <CardDescription>
          Parciales y recuperatorios de cada materia en esta edición. Un recuperatorio dice qué parcial
          recupera.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {materias.map((m) => {
          const evs = evaluaciones.filter((e) => e.materia_id === m.id);
          const parciales = evs.filter((e) => e.tipo === "parcial");
          const n = nuevas[m.id] ?? { nombre: "", recupera: AGREGAR };
          return (
            <div key={m.id} className="grid gap-2">
              <p className="text-sm font-medium">{m.nombre}</p>
              {evs.map((e) => (
                <div key={e.id} className="flex items-center gap-2">
                  <CampoRenombrable
                    ariaLabel={`Nombre de ${e.nombre}`}
                    valor={e.nombre}
                    onGuardar={(v) => correr(() => renombrarEvaluacion(e.id, v))}
                  />
                  {e.recupera_id && (
                    <span className="text-muted-foreground shrink-0 text-xs">
                      recupera {evs.find((x) => x.id === e.recupera_id)?.nombre}
                    </span>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Input
                  aria-label={`Nueva evaluación de ${m.nombre}`}
                  placeholder={n.recupera === AGREGAR ? `Parcial ${parciales.length + 1}` : "Recuperatorio"}
                  value={n.nombre}
                  maxLength={60}
                  className="h-8 w-40"
                  onChange={(e) => setNuevas((x) => ({ ...x, [m.id]: { ...n, nombre: e.target.value } }))}
                />
                <Selector
                  ariaLabel="Tipo de evaluación"
                  className="h-8 w-44"
                  value={n.recupera}
                  onChange={(v) => setNuevas((x) => ({ ...x, [m.id]: { ...n, recupera: v } }))}
                  opciones={[
                    { value: AGREGAR, label: "Parcial" },
                    ...parciales.map((p) => ({ value: p.id, label: `Recupera ${p.nombre}` })),
                  ]}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={isPending || !n.nombre.trim()}
                  onClick={() =>
                    correr(
                      () => crearEvaluacion(edicion.id, m.id, n.nombre, n.recupera === AGREGAR ? null : n.recupera),
                      "Evaluación agregada.",
                      () => setNuevas((x) => ({ ...x, [m.id]: { nombre: "", recupera: AGREGAR } })),
                    )
                  }
                >
                  <Plus className="size-4" />
                  Agregar
                </Button>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function CatalogosCard({ datos, todasMaterias }: { datos: DatosEdicion; todasMaterias: Materia[] }) {
  const [isPending, correr] = useAccion();
  const [materia, setMateria] = useState("");
  const [tipo, setTipo] = useState("");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Materias y tipos de seminario</CardTitle>
        <CardDescription>Valen para todas las ediciones. Desactivar oculta sin borrar.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <p className="text-sm font-medium">Materias</p>
          {todasMaterias.map((m) => (
            <label key={m.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={m.activa}
                disabled={isPending}
                onCheckedChange={(v) => correr(() => cambiarActivoCatalogo("materia", m.id, !!v))}
              />
              {m.nombre}
            </label>
          ))}
          <div className="flex gap-2">
            <Input aria-label="Nueva materia" placeholder="Nueva materia" value={materia} onChange={(e) => setMateria(e.target.value)} className="h-8" maxLength={80} />
            <Button
              size="sm"
              variant="outline"
              className="h-8"
              disabled={isPending || !materia.trim()}
              onClick={() => correr(() => crearCatalogo("materia", materia), "Materia agregada.", () => setMateria(""))}
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </div>
        <div className="grid content-start gap-2">
          <p className="text-sm font-medium">Tipos de seminario</p>
          {datos.tipos.map((t) => (
            <label key={t.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={t.activo}
                disabled={isPending}
                onCheckedChange={(v) => correr(() => cambiarActivoCatalogo("tipo", t.id, !!v))}
              />
              {t.nombre}
            </label>
          ))}
          <div className="flex gap-2">
            <Input aria-label="Nuevo tipo" placeholder="Nuevo tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className="h-8" maxLength={80} />
            <Button
              size="sm"
              variant="outline"
              className="h-8"
              disabled={isPending || !tipo.trim()}
              onClick={() => correr(() => crearCatalogo("tipo", tipo), "Tipo agregado.", () => setTipo(""))}
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
