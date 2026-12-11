"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { Selector } from "@/components/features/selector";
import { mensajeDeError } from "@/lib/errores";
import { detectarFilaEncabezados, textoCelda, type Celda } from "@/lib/becas/importacion";
import type { DatosEdicion } from "@/lib/seminario/cargar";
import {
  CAMPOS_SEMINARIO,
  MAX_FILAS_SEMINARIO,
  armarFilasSeminario,
  detectarColumnasSeminario,
  type CampoSeminario,
  type EvaluacionImportable,
  type MapeoSeminario,
} from "@/lib/seminario/importacion";
import {
  aplicarImportacionSeminario,
  previsualizarImportacionSeminario,
  type VistaImportacionSeminario,
} from "./actions";

type Hoja = { nombre: string; filas: Celda[][] };
const NO_USAR = "_";

function letraColumna(indice: number): string {
  let n = indice;
  let letras = "";
  do {
    letras = String.fromCharCode(65 + (n % 26)) + letras;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return letras;
}

export function ImportarSeminarioDialog({ datos, onClose }: { datos: DatosEdicion; onClose: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [archivo, setArchivo] = useState<string | null>(null);
  const [hojas, setHojas] = useState<Hoja[]>([]);
  const [hojaIdx, setHojaIdx] = useState(0);
  const [filaEnc, setFilaEnc] = useState(0);
  const [mapeo, setMapeo] = useState<MapeoSeminario | null>(null);
  const [vista, setVista] = useState<VistaImportacionSeminario | null>(null);

  const evaluaciones: EvaluacionImportable[] = useMemo(
    () =>
      datos.materias.flatMap((m) =>
        datos.evaluaciones
          .filter((e) => e.materia_id === m.id)
          .map((e) => ({ id: e.id, materia: m.nombre, nombre: e.nombre })),
      ),
    [datos.materias, datos.evaluaciones],
  );

  const hoja = hojas[hojaIdx];

  function elegirHoja(lista: Hoja[], indice: number) {
    const filas = lista[indice]?.filas ?? [];
    const enc = detectarFilaEncabezados(filas);
    setHojaIdx(indice);
    setFilaEnc(enc);
    setMapeo(detectarColumnasSeminario(filas[enc] ?? [], evaluaciones));
    setVista(null);
  }

  async function leerArchivo(file: File) {
    setError(null);
    setVista(null);
    setLeyendo(true);
    try {
      const { default: readXlsxFile } = await import("read-excel-file/browser");
      const resultado = await readXlsxFile(file);
      const lista: Hoja[] = resultado
        .map((h) => ({ nombre: h.sheet, filas: h.data as unknown as Celda[][] }))
        .filter((h) => h.filas.length > 0);
      if (lista.length === 0) {
        setError("El archivo no tiene filas.");
        setHojas([]);
        return;
      }
      const conDni = lista.findIndex(
        (h) => detectarColumnasSeminario(h.filas[detectarFilaEncabezados(h.filas)] ?? [], []).campos.dni !== null,
      );
      setArchivo(file.name);
      setHojas(lista);
      elegirHoja(lista, conDni >= 0 ? conDni : 0);
    } catch {
      setHojas([]);
      setError("No se pudo leer el archivo. Tiene que ser un Excel .xlsx (desde Google Sheets: Archivo → Descargar → Microsoft Excel).");
    } finally {
      setLeyendo(false);
    }
  }

  const encabezados = useMemo(() => hoja?.filas[filaEnc] ?? [], [hoja, filaEnc]);
  const opcionesColumna = useMemo(() => {
    const ancho = Math.max(encabezados.length, ...(hoja?.filas.slice(0, 50).map((f) => f.length) ?? [0]));
    return [
      { value: NO_USAR, label: "— No usar —" },
      ...Array.from({ length: ancho }, (_, i) => ({
        value: String(i),
        label: `${letraColumna(i)}: ${textoCelda(encabezados[i]) ?? "(sin título)"}`.slice(0, 60),
      })),
    ];
  }, [encabezados, hoja]);

  const lectura = useMemo(
    () => (hoja && mapeo ? armarFilasSeminario(hoja.filas, filaEnc, mapeo, evaluaciones) : null),
    [hoja, mapeo, filaEnc, evaluaciones],
  );
  const c = mapeo?.campos;
  const tieneNombre = !!c && (c.apellido !== null || c.apellido_nombre !== null || c.nombre !== null);
  const listo = !!lectura && lectura.filas.length > 0 && c?.dni !== null && tieneNombre;
  const demasiadas = (lectura?.filas.length ?? 0) > MAX_FILAS_SEMINARIO;

  function cambiarCampo(campo: CampoSeminario, v: string) {
    setMapeo((m) => (m ? { ...m, campos: { ...m.campos, [campo]: v === NO_USAR ? null : Number(v) } } : m));
    setVista(null);
  }
  function cambiarNota(evId: string, v: string) {
    setMapeo((m) => (m ? { ...m, notas: { ...m.notas, [evId]: v === NO_USAR ? null : Number(v) } } : m));
    setVista(null);
  }

  function revisar() {
    if (!lectura) return;
    setError(null);
    startTransition(async () => {
      try {
        const r = await previsualizarImportacionSeminario(datos.edicion.id, lectura.filas);
        if ("error" in r) setError(r.error);
        else setVista(r.vista);
      } catch (e) {
        setError(mensajeDeError(e, "No se pudo revisar el archivo."));
      }
    });
  }

  function importar() {
    if (!lectura) return;
    setError(null);
    startTransition(async () => {
      try {
        const r = await aplicarImportacionSeminario(datos.edicion.id, lectura.filas);
        if ("error" in r) {
          setError(r.error);
          return;
        }
        toast.success(`${r.inscriptos} ingresante${r.inscriptos !== 1 ? "s" : ""} cargado${r.inscriptos !== 1 ? "s" : ""} · ${r.notas} nota${r.notas !== 1 ? "s" : ""}`);
        onClose();
      } catch (e) {
        setError(mensajeDeError(e, "No se pudo importar."));
      }
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Importar el Excel del seminario</DialogTitle>
          <DialogDescription>
            Carga ingresantes y notas en {datos.edicion.nombre}. Se identifican por DNI: importar dos veces
            no duplica, y una nota solo se reemplaza si cambió (queda en el historial). No se mandan mails.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="imp-sem-archivo">Archivo (.xlsx)</Label>
            <Input
              id="imp-sem-archivo"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={leyendo || isPending}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) leerArchivo(f);
              }}
            />
            {leyendo && <p className="text-muted-foreground text-sm">Leyendo…</p>}
          </div>

          {hoja && mapeo && (
            <>
              <div className="flex flex-wrap gap-3">
                {hojas.length > 1 && (
                  <div className="grid gap-1.5">
                    <Label>Hoja</Label>
                    <Selector
                      ariaLabel="Hoja"
                      className="w-48"
                      value={String(hojaIdx)}
                      onChange={(v) => elegirHoja(hojas, Number(v))}
                      opciones={hojas.map((h, i) => ({ value: String(i), label: h.nombre }))}
                    />
                  </div>
                )}
                <div className="grid gap-1.5">
                  <Label htmlFor="imp-sem-enc">Fila de títulos</Label>
                  <Input
                    id="imp-sem-enc"
                    className="w-24"
                    inputMode="numeric"
                    value={String(filaEnc + 1)}
                    onChange={(e) => {
                      const n = Math.max(1, Math.min(hoja.filas.length, Number(e.target.value) || 1)) - 1;
                      setFilaEnc(n);
                      setMapeo(detectarColumnasSeminario(hoja.filas[n] ?? [], evaluaciones));
                      setVista(null);
                    }}
                  />
                </div>
                <p className="text-muted-foreground self-end pb-2 text-sm">{archivo}</p>
              </div>

              <div className="grid gap-2">
                <p className="text-sm font-medium">Datos del ingresante</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {CAMPOS_SEMINARIO.map(({ campo, label }) => (
                    <div key={campo} className="flex items-center gap-2">
                      <span className="w-40 shrink-0 text-sm">{label}</span>
                      <Selector
                        ariaLabel={label}
                        className="min-w-0 flex-1"
                        value={mapeo.campos[campo] === null ? NO_USAR : String(mapeo.campos[campo])}
                        onChange={(v) => cambiarCampo(campo, v)}
                        opciones={opcionesColumna}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {evaluaciones.length > 0 && (
                <div className="grid gap-2">
                  <p className="text-sm font-medium">Notas</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {evaluaciones.map((ev) => (
                      <div key={ev.id} className="flex items-center gap-2">
                        <span className="w-40 shrink-0 truncate text-sm" title={`${ev.materia} · ${ev.nombre}`}>
                          {ev.materia} · {ev.nombre}
                        </span>
                        <Selector
                          ariaLabel={`${ev.materia} ${ev.nombre}`}
                          className="min-w-0 flex-1"
                          value={mapeo.notas[ev.id] == null ? NO_USAR : String(mapeo.notas[ev.id])}
                          onChange={(v) => cambiarNota(ev.id, v)}
                          opciones={opcionesColumna}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {lectura && (
                <div className="bg-muted/40 grid gap-1 rounded-lg border p-3 text-sm">
                  <p>
                    <strong>{lectura.filas.length}</strong> fila{lectura.filas.length !== 1 ? "s" : ""} con DNI
                    {lectura.sinDni > 0 && ` · ${lectura.sinDni} sin DNI (se saltean)`}
                    {lectura.repetidas > 0 && ` · ${lectura.repetidas} DNI repetido${lectura.repetidas !== 1 ? "s" : ""} (se usa la primera)`}
                  </p>
                  {c?.dni === null && <p className="text-destructive">Elegí la columna del DNI.</p>}
                  {!tieneNombre && <p className="text-destructive">Elegí la columna del apellido o del nombre completo.</p>}
                  {demasiadas && <p className="text-destructive">Son más de {MAX_FILAS_SEMINARIO} filas: dividí el archivo.</p>}
                  {lectura.notasInvalidas.length > 0 && (
                    <div className="text-amber-700 dark:text-amber-400">
                      <p className="flex items-center gap-1.5">
                        <TriangleAlert className="size-4" />
                        {lectura.notasInvalidas.length} nota{lectura.notasInvalidas.length !== 1 ? "s" : ""} no se entiende
                        {lectura.notasInvalidas.length !== 1 ? "n" : ""} y no se carga{lectura.notasInvalidas.length !== 1 ? "n" : ""}:
                      </p>
                      <ul className="ml-6 list-disc text-xs">
                        {lectura.notasInvalidas.slice(0, 8).map((n, i) => (
                          <li key={i}>
                            Fila {n.fila}, {n.columna}: &quot;{n.valor}&quot;
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {vista && (
                <div className="grid gap-1 rounded-lg border p-3 text-sm">
                  <p className="font-medium">Qué va a pasar</p>
                  <ul className="ml-5 list-disc">
                    <li>{vista.inscripcionesNuevas} inscripciones nuevas ({vista.estudiantesNuevos} no estaban en el padrón)</li>
                    {vista.yaInscriptos > 0 && <li>{vista.yaInscriptos} ya estaban inscriptos: se completan datos que falten</li>}
                    <li>
                      {vista.notas} notas{vista.notasQueCambian > 0 && `, de las cuales ${vista.notasQueCambian} cambian una nota ya cargada`}
                    </li>
                    {vista.comisionesNuevas.length > 0 && <li>Comisiones nuevas: {vista.comisionesNuevas.join(", ")}</li>}
                    {vista.tiposNuevos.length > 0 && <li>Tipos nuevos: {vista.tiposNuevos.join(", ")}</li>}
                  </ul>
                </div>
              )}
            </>
          )}

          {error && <p className="text-destructive text-sm">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancelar
          </Button>
          {vista ? (
            <Button onClick={importar} disabled={isPending || !listo || demasiadas}>
              {isPending ? "Importando…" : "Importar"}
            </Button>
          ) : (
            <Button onClick={revisar} disabled={isPending || !listo || demasiadas}>
              {isPending ? "Revisando…" : "Revisar"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
