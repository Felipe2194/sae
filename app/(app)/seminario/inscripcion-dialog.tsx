"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Selector } from "@/components/features/selector";
import { MailsDelAlumno } from "@/components/features/mails-del-alumno";
import { useConfirmar } from "@/components/features/confirmar-dialog";
import { mensajeDeError } from "@/lib/errores";
import { cn } from "@/lib/utils";
import type { DatosEdicion } from "@/lib/seminario/cargar";
import type { ResultadoMateria } from "@/lib/seminario/regla";
import {
  CLASE_CONDICION,
  ESTADOS_INSCRIPCION,
  LABEL_CONDICION,
  formatoNota,
  textoNota,
  type EstadoInscripcion,
  type HistorialNota,
  type Inscripcion,
} from "@/lib/seminario/tipos";
import { fechaCorta } from "../mails/tipos";
import { anularInscripcion, guardarInscripcion, obtenerHistorial, type DatosInscripcion } from "./actions";

const NINGUNO = "_";

export function InscripcionDialog({
  datos,
  inscripcion,
  condiciones,
  puedeEditar,
  onClose,
}: {
  datos: DatosEdicion;
  inscripcion: Inscripcion | null;
  condiciones: Record<string, ResultadoMateria> | null;
  puedeEditar: boolean;
  onClose: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirmar, dialogoConfirmar] = useConfirmar();
  const [form, setForm] = useState<DatosInscripcion>(() => ({
    dni: inscripcion?.dni ?? "",
    apellido: inscripcion?.apellido ?? "",
    nombre: inscripcion?.nombre ?? "",
    legajo: inscripcion?.legajo ?? "",
    carrera: inscripcion?.carrera ?? "",
    email: inscripcion?.email ?? "",
    telefono: inscripcion?.telefono ?? "",
    tipo_id: inscripcion?.tipo_id ?? datos.tipos.find((t) => t.activo)?.id ?? null,
    comision_id: inscripcion?.comision_id ?? null,
    estado: inscripcion?.estado ?? "inscripto",
    cursando: inscripcion?.cursando ?? true,
    autogestion_creada: inscripcion?.autogestion_creada ?? false,
    autogestion_fecha: inscripcion?.autogestion_fecha ?? null,
    autogestion_usuario: inscripcion?.autogestion_usuario ?? "",
    observaciones: inscripcion?.observaciones ?? "",
  }));
  const [historial, setHistorial] = useState<HistorialNota[] | null>(null);

  useEffect(() => {
    if (!inscripcion) return;
    let vigente = true;
    obtenerHistorial(inscripcion.id)
      .then((h) => vigente && setHistorial(h))
      .catch(() => vigente && setHistorial([]));
    return () => {
      vigente = false;
    };
  }, [inscripcion]);

  const campo =
    (k: keyof DatosInscripcion) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  function guardar() {
    setError(null);
    startTransition(async () => {
      try {
        const r = await guardarInscripcion(datos.edicion.id, inscripcion?.id ?? null, form);
        if ("error" in r) {
          setError(r.error);
          return;
        }
        toast.success(
          r.mail === "encolado"
            ? "Guardado. Se le mandó el mail de autogestión."
            : r.mail === "sin_email"
              ? "Guardado. No se mandó el mail de autogestión: no tiene mail cargado."
              : "Guardado.",
        );
        onClose();
      } catch (e) {
        setError(mensajeDeError(e, "No se pudo guardar."));
      }
    });
  }

  function restaurar() {
    if (!inscripcion) return;
    startTransition(async () => {
      try {
        const r = await anularInscripcion(inscripcion.id, false);
        if ("error" in r) setError(r.error);
        else {
          toast.success("Inscripción restaurada.");
          onClose();
        }
      } catch (e) {
        setError(mensajeDeError(e, "No se pudo restaurar."));
      }
    });
  }

  async function anular() {
    if (!inscripcion) return;
    const ok = await confirmar({
      titulo: "¿Anular esta inscripción?",
      descripcion:
        "Deja de aparecer en las listas y en la grilla de notas. No se borra nada: las notas y el historial quedan, y se puede restaurar.",
      destructivo: true,
    });
    if (!ok) return;
    startTransition(async () => {
      try {
        const r = await anularInscripcion(inscripcion.id, true);
        if ("error" in r) setError(r.error);
        else {
          toast.success("Inscripción anulada.");
          onClose();
        }
      } catch (e) {
        setError(mensajeDeError(e, "No se pudo anular."));
      }
    });
  }

  const anulada = !!inscripcion?.anulada_en;
  const soloLectura = !puedeEditar || anulada;
  const notasDe = (evId: string) =>
    datos.notas.find((n) => n.inscripcion_id === inscripcion?.id && n.evaluacion_id === evId);

  return (
    <Dialog open onOpenChange={(o) => !o && !isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {inscripcion ? `${inscripcion.apellido}${inscripcion.nombre ? `, ${inscripcion.nombre}` : ""}` : "Nuevo ingresante"}
          </DialogTitle>
          <DialogDescription>
            {inscripcion
              ? `${datos.edicion.nombre} · DNI ${inscripcion.dni}${anulada ? " · ANULADA" : ""}`
              : `Se inscribe en ${datos.edicion.nombre}. Si el DNI ya está en el padrón (por ejemplo, por Becas), se usan esos datos.`}
          </DialogDescription>
        </DialogHeader>

        <fieldset disabled={soloLectura || isPending} className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="i-dni">DNI *</Label>
            <Input id="i-dni" inputMode="numeric" value={form.dni} onChange={campo("dni")} maxLength={12} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="i-legajo">Legajo</Label>
            <Input id="i-legajo" value={form.legajo} onChange={campo("legajo")} maxLength={30} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="i-apellido">Apellido *</Label>
            <Input id="i-apellido" value={form.apellido} onChange={campo("apellido")} maxLength={120} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="i-nombre">Nombre</Label>
            <Input id="i-nombre" value={form.nombre} onChange={campo("nombre")} maxLength={120} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="i-email">Mail</Label>
            <Input id="i-email" type="email" value={form.email} onChange={campo("email")} maxLength={200} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="i-tel">Teléfono</Label>
            <Input id="i-tel" value={form.telefono} onChange={campo("telefono")} maxLength={40} />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="i-carrera">Carrera</Label>
            <Input id="i-carrera" value={form.carrera} onChange={campo("carrera")} maxLength={120} />
          </div>
          <div className="grid gap-1.5">
            <Label>Comisión</Label>
            <Selector
              ariaLabel="Comisión"
              disabled={soloLectura}
              value={form.comision_id ?? NINGUNO}
              onChange={(v) => setForm((f) => ({ ...f, comision_id: v === NINGUNO ? null : v }))}
              opciones={[{ value: NINGUNO, label: "Sin comisión" }, ...datos.comisiones.map((c) => ({ value: c.id, label: c.nombre }))]}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Tipo de seminario</Label>
            <Selector
              ariaLabel="Tipo de seminario"
              disabled={soloLectura}
              value={form.tipo_id ?? NINGUNO}
              onChange={(v) => setForm((f) => ({ ...f, tipo_id: v === NINGUNO ? null : v }))}
              opciones={[
                { value: NINGUNO, label: "Sin definir" },
                ...datos.tipos
                  .filter((t) => t.activo || t.id === form.tipo_id)
                  .map((t) => ({ value: t.id, label: t.nombre })),
              ]}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Estado</Label>
            <Selector
              ariaLabel="Estado"
              disabled={soloLectura}
              value={form.estado}
              onChange={(v) => setForm((f) => ({ ...f, estado: v as EstadoInscripcion }))}
              opciones={ESTADOS_INSCRIPCION}
            />
          </div>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <Checkbox
              checked={form.cursando}
              onCheckedChange={(v) => setForm((f) => ({ ...f, cursando: !!v }))}
              disabled={soloLectura}
            />
            Está cursando
          </label>

          <div className="bg-muted/40 grid gap-3 rounded-lg border p-3 sm:col-span-2 sm:grid-cols-3">
            <label className="flex items-center gap-2 text-sm sm:col-span-3">
              <Checkbox
                checked={form.autogestion_creada}
                onCheckedChange={(v) =>
                  setForm((f) => ({
                    ...f,
                    autogestion_creada: !!v,
                    autogestion_fecha: v && !f.autogestion_fecha ? hoyArgentina() : f.autogestion_fecha,
                    autogestion_usuario: v && !f.autogestion_usuario ? f.dni : f.autogestion_usuario,
                  }))
                }
                disabled={soloLectura}
              />
              <span className="font-medium">Cuenta de autogestión creada</span>
            </label>
            {form.autogestion_creada && (
              <>
                <div className="grid gap-1.5">
                  <Label htmlFor="i-ag-fecha">Fecha</Label>
                  <Input
                    id="i-ag-fecha"
                    type="date"
                    value={form.autogestion_fecha ?? ""}
                    onChange={(e) => setForm((f) => ({ ...f, autogestion_fecha: e.target.value || null }))}
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="i-ag-usuario">Usuario</Label>
                  <Input id="i-ag-usuario" value={form.autogestion_usuario} onChange={campo("autogestion_usuario")} maxLength={80} />
                </div>
                {!inscripcion?.autogestion_creada && (
                  <p className="text-muted-foreground text-xs sm:col-span-3">
                    Al guardar se le manda el mail automático de autogestión, si está configurado en Mails → Automáticos.
                  </p>
                )}
              </>
            )}
          </div>

          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="i-obs">Observaciones</Label>
            <Textarea id="i-obs" rows={2} value={form.observaciones} onChange={campo("observaciones")} maxLength={2000} />
          </div>
        </fieldset>

        {error && <p className="text-destructive text-sm">{error}</p>}

        {inscripcion && condiciones && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Notas</h3>
            <div className="grid gap-2 sm:grid-cols-3">
              {datos.materias.map((m) => {
                const r = condiciones[m.id];
                const evs = datos.evaluaciones.filter((e) => e.materia_id === m.id);
                return (
                  <div key={m.id} className="rounded-lg border p-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{m.nombre}</span>
                      <span className={cn("rounded-md border px-1.5 py-0.5 text-[11px] font-medium", CLASE_CONDICION[r.condicion])}>
                        {LABEL_CONDICION[r.condicion]}
                      </span>
                    </div>
                    <ul className="text-muted-foreground text-xs">
                      {evs.map((e) => (
                        <li key={e.id} className="flex justify-between">
                          <span>{e.nombre}</span>
                          <span className="text-foreground tabular-nums">{textoNota(notasDe(e.id)) || "—"}</span>
                        </li>
                      ))}
                      {r.nota !== null && (
                        <li className="text-foreground mt-1 flex justify-between border-t pt-1">
                          <span>Nota final</span>
                          <span className="tabular-nums">{formatoNota(r.nota)}</span>
                        </li>
                      )}
                    </ul>
                  </div>
                );
              })}
            </div>

            <h3 className="mt-2 text-sm font-medium">Historial de notas</h3>
            {historial === null ? (
              <p className="text-muted-foreground text-sm">Cargando…</p>
            ) : historial.length === 0 ? (
              <p className="text-muted-foreground text-sm">Sin cambios registrados.</p>
            ) : (
              <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto text-sm">
                {historial.map((h, i) => (
                  <li key={i} className="flex flex-wrap gap-x-2">
                    <span className="text-muted-foreground w-24 shrink-0 text-xs tabular-nums">{fechaCorta(h.cambiado_en, true)}</span>
                    <span>
                      {h.materia} · {h.evaluacion}:{" "}
                      {h.valor_anterior !== null || h.ausente_anterior ? (
                        <>
                          <s className="text-muted-foreground">
                            {textoNota({ valor: h.valor_anterior, ausente: !!h.ausente_anterior })}
                          </s>{" "}
                          →{" "}
                        </>
                      ) : null}
                      <strong>{textoNota({ valor: h.valor_nuevo, ausente: h.ausente_nuevo }) || "vacía"}</strong>
                    </span>
                    <span className="text-muted-foreground text-xs">{h.usuario ?? ""}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-2">
              <MailsDelAlumno estudianteId={inscripcion.estudiante_id} />
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {anulada && puedeEditar ? (
            <Button variant="outline" onClick={restaurar} disabled={isPending}>
              Restaurar inscripción
            </Button>
          ) : inscripcion && puedeEditar ? (
            <Button variant="ghost" className="text-destructive" onClick={anular} disabled={isPending}>
              Anular inscripción
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={isPending}>
              {soloLectura ? "Cerrar" : "Cancelar"}
            </Button>
            {!soloLectura && (
              <Button onClick={guardar} disabled={isPending || !form.dni.trim() || !form.apellido.trim()}>
                {isPending ? "Guardando…" : inscripcion ? "Guardar" : "Inscribir"}
              </Button>
            )}
          </div>
        </DialogFooter>
        {dialogoConfirmar}
      </DialogContent>
    </Dialog>
  );
}

function hoyArgentina(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}
