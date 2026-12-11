"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileSpreadsheet, NotebookPen, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Selector } from "@/components/features/selector";
import { mensajeDeError } from "@/lib/errores";
import { cn } from "@/lib/utils";
import type { DatosEdicion } from "@/lib/seminario/cargar";
import type { Materia } from "@/lib/seminario/tipos";
import { crearEdicion } from "./actions";
import { IngresantesTab } from "./ingresantes-tab";
import { NotasTab } from "./notas-tab";
import { ConfiguracionTab } from "./configuracion-tab";
import { ImportarSeminarioDialog } from "./importar-dialog";

export type PropsSeminario = {
  anioActual: number;
  puedeEditar: boolean;
  // Permiso del módulo (lector o más). Un profe sin permiso solo ve Notas.
  veTodo: boolean;
  ediciones: { id: string; nombre: string; anio: number; activa: boolean }[];
  datos: DatosEdicion | null;
  usuarios: { id: string; nombre: string }[];
  todasMaterias: Materia[];
  misAsignaciones: { comision_id: string; materia_id: string }[];
};

type Pestaña = "ingresantes" | "notas" | "configuracion";

export function SeminarioCliente(props: PropsSeminario) {
  const { puedeEditar, veTodo, ediciones, datos } = props;
  const router = useRouter();
  const [pestaña, setPestaña] = useState<Pestaña>(veTodo ? "ingresantes" : "notas");
  const [nuevaAbierta, setNuevaAbierta] = useState(false);
  const [importarAbierto, setImportarAbierto] = useState(false);
  // Fuera de Ingresantes (que tiene el filtro "Anuladas") no cuentan.
  const vigentes = useMemo(
    () => (datos ? { ...datos, inscripciones: datos.inscripciones.filter((i) => !i.anulada_en) } : null),
    [datos],
  );

  const pestañas: { value: Pestaña; label: string }[] = [
    ...(veTodo ? [{ value: "ingresantes" as const, label: "Ingresantes" }] : []),
    { value: "notas", label: "Notas" },
    ...(puedeEditar ? [{ value: "configuracion" as const, label: "Configuración" }] : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Seminario de Ingreso</h1>
          <p className="text-muted-foreground text-sm">
            {veTodo
              ? "Ingresantes, comisiones y notas de cada materia, con el historial de cada cambio."
              : "Cargá las notas de tus comisiones."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ediciones.length > 0 && datos && (
            <Selector
              ariaLabel="Edición"
              className="w-48"
              value={datos.edicion.id}
              onChange={(v) => router.push(`/seminario?edicion=${v}`)}
              opciones={ediciones.map((e) => ({ value: e.id, label: e.activa ? e.nombre : `${e.nombre} (cerrada)` }))}
            />
          )}
          {puedeEditar && datos && (
            <Button size="sm" variant="outline" className="h-9" onClick={() => setImportarAbierto(true)}>
              <FileSpreadsheet className="size-4" />
              Importar Excel
            </Button>
          )}
          {puedeEditar && ediciones.length > 0 && (
            <Button size="sm" variant="outline" className="h-9" onClick={() => setNuevaAbierta(true)}>
              <Plus className="size-4" />
              Nueva edición
            </Button>
          )}
        </div>
      </div>

      {!datos ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <NotebookPen className="text-muted-foreground size-8" />
            <p className="font-medium">Todavía no hay ninguna edición del seminario</p>
            <p className="text-muted-foreground max-w-md text-sm">
              Una edición es cada seminario (por ejemplo, el de {props.anioActual + 1}). Se crea con
              Matemática, Física y Orientación Universitaria, dos parciales por materia y una comisión;
              todo se puede ajustar después.
            </p>
            {puedeEditar ? (
              <Button onClick={() => setNuevaAbierta(true)}>Crear la primera edición</Button>
            ) : (
              <p className="text-muted-foreground text-sm">Pedile a quien coordina el seminario que la cree.</p>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {pestañas.length > 1 && (
            <div className="bg-muted flex w-full items-center gap-1 overflow-x-auto rounded-lg p-1 sm:w-fit">
              {pestañas.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setPestaña(p.value)}
                  className={cn(
                    "shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    pestaña === p.value
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {pestaña === "ingresantes" && veTodo && <IngresantesTab datos={datos} puedeEditar={puedeEditar} />}
          {pestaña === "notas" && vigentes && (
            <NotasTab
              key={datos.edicion.id}
              datos={vigentes}
              puedeEditar={puedeEditar}
              misAsignaciones={props.misAsignaciones}
            />
          )}
          {pestaña === "configuracion" && puedeEditar && (
            <ConfiguracionTab datos={vigentes!} usuarios={props.usuarios} todasMaterias={props.todasMaterias} />
          )}
        </>
      )}

      {nuevaAbierta && (
        <NuevaEdicionDialog
          anioSugerido={props.anioActual + (ediciones.some((e) => e.anio === props.anioActual + 1) ? 2 : 1)}
          onClose={() => setNuevaAbierta(false)}
          onCreada={(id) => router.push(`/seminario?edicion=${id}`)}
        />
      )}
      {importarAbierto && datos && (
        <ImportarSeminarioDialog datos={datos} onClose={() => setImportarAbierto(false)} />
      )}
    </div>
  );
}

function NuevaEdicionDialog({
  anioSugerido,
  onClose,
  onCreada,
}: {
  anioSugerido: number;
  onClose: () => void;
  onCreada: (id: string) => void;
}) {
  const [anio, setAnio] = useState(String(anioSugerido));
  const [nombre, setNombre] = useState(`Seminario ${anioSugerido}`);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function crear() {
    setError(null);
    startTransition(async () => {
      try {
        const r = await crearEdicion(nombre, Number(anio));
        if ("error" in r) setError(r.error);
        else {
          toast.success("Edición creada.");
          onClose();
          onCreada(r.id);
        }
      } catch (e) {
        setError(mensajeDeError(e, "No se pudo crear la edición."));
      }
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nueva edición del seminario</DialogTitle>
          <DialogDescription>
            Se crea con las materias activas, dos parciales por materia y una comisión.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ed-anio">Año de ingreso</Label>
            <Input
              id="ed-anio"
              inputMode="numeric"
              value={anio}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 4);
                if (nombre === `Seminario ${anio}`) setNombre(`Seminario ${v}`);
                setAnio(v);
              }}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ed-nombre">Nombre</Label>
            <Input id="ed-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} />
          </div>
          {error && <p className="text-destructive text-sm">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancelar
          </Button>
          <Button onClick={crear} disabled={isPending || !nombre.trim() || anio.length !== 4}>
            {isPending ? "Creando…" : "Crear"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
