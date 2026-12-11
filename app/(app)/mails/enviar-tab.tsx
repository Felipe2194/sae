"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Send, TriangleAlert, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Selector } from "@/components/features/selector";
import { useConfirmar } from "@/components/features/confirmar-dialog";
import { crearTanda, previsualizarDestinatarios, type VistaDestinatarios } from "./actions";
import type { FiltroDestinatarios, Plantilla } from "./tipos";

const TODOS = "_";

export function EnviarTab({
  plantillas,
  puedeEditar,
  carreras,
  programas,
  anios,
  seminarios,
  proveedor,
  onEnviado,
}: {
  plantillas: Plantilla[];
  puedeEditar: boolean;
  carreras: string[];
  programas: { id: string; nombre: string }[];
  anios: number[];
  seminarios: EdicionParaFiltro[];
  proveedor: "prueba" | "graph" | "smtp";
  onEnviado: () => void;
}) {
  const [plantillaId, setPlantillaId] = useState(plantillas[0]?.id ?? "");
  const [texto, setTexto] = useState("");
  const [carrera, setCarrera] = useState(TODOS);
  const [programaId, setProgramaId] = useState(TODOS);
  const [anio, setAnio] = useState(TODOS);
  const [soloActivas, setSoloActivas] = useState(true);
  const [edicionId, setEdicionId] = useState(TODOS);
  const [comisionId, setComisionId] = useState(TODOS);
  const [resultado, setResultado] = useState(TODOS);
  const [lista, setLista] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [vista, setVista] = useState<VistaDestinatarios | null>(null);
  const [buscando, startBuscar] = useTransition();
  const [enviando, startEnviar] = useTransition();
  const [confirmar, dialogoConfirmar] = useConfirmar();

  if (plantillas.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Primero creá (o activá) una plantilla en la pestaña Plantillas.
      </p>
    );
  }

  const filtro = (): FiltroDestinatarios => ({
    texto: texto || undefined,
    carrera: carrera === TODOS ? undefined : carrera,
    programaId: programaId === TODOS ? undefined : programaId,
    anio: anio === TODOS ? undefined : Number(anio),
    soloActivas,
    lista: lista || undefined,
    seminarioEdicionId: edicionId === TODOS ? undefined : edicionId,
    seminarioComisionId: edicionId === TODOS || comisionId === TODOS ? undefined : comisionId,
    seminarioResultado:
      edicionId === TODOS || resultado === TODOS ? undefined : (resultado as "aprobados" | "con_pendientes"),
  });
  const edicion = seminarios.find((s) => s.id === edicionId);

  // Cualquier cambio de filtro invalida la vista previa: hay que volver a
  // mirar a quiénes les llega antes de enviar.
  const cambia =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setVista(null);
    };

  function verDestinatarios() {
    startBuscar(async () => {
      const r = await previsualizarDestinatarios(plantillaId, filtro());
      if ("error" in r) toast.error(r.error);
      else setVista(r.vista);
    });
  }

  async function enviar() {
    if (!vista) return;
    const n = vista.total - vista.sinEmail;
    const ok = await confirmar({
      titulo: `¿Enviar a ${n} alumno${n === 1 ? "" : "s"}?`,
      descripcion:
        proveedor === "prueba"
          ? "Modo prueba: no sale ningún mail, quedan registrados como simulados."
          : "Sale un mail individual a cada uno, de a unos 20 por minuto. Lo que quede en cola se puede cancelar desde el Registro.",
      confirmar: "Enviar",
    });
    if (!ok) return;
    startEnviar(async () => {
      const r = await crearTanda(plantillaId, filtro(), descripcion);
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      toast.success(
        `${r.encolados} mails en cola.` + (r.sinEmail ? ` ${r.sinEmail} alumnos sin mail quedaron afuera.` : ""),
      );
      setVista(null);
      onEnviado();
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-1.5">
            <Label>Plantilla</Label>
            <Selector
              value={plantillaId}
              onChange={cambia(setPlantillaId)}
              opciones={plantillas.map((p) => ({ value: p.id, label: p.nombre }))}
              ariaLabel="Plantilla"
            />
          </div>

          <p className="text-muted-foreground -mb-1 pt-1 text-xs font-medium tracking-wide uppercase">
            A quiénes
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="env-texto">Buscar</Label>
            <Input
              id="env-texto"
              value={texto}
              onChange={(e) => cambia(setTexto)(e.target.value)}
              placeholder="Apellido, nombre, DNI o legajo"
            />
          </div>
          {carreras.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label>Carrera</Label>
              <Selector
                value={carrera}
                onChange={cambia(setCarrera)}
                opciones={[{ value: TODOS, label: "Todas" }, ...carreras.map((c) => ({ value: c, label: c }))]}
                ariaLabel="Carrera"
              />
            </div>
          )}
          {programas.length > 0 && (
            <div className="grid grid-cols-[1fr_110px] gap-2">
              <div className="flex flex-col gap-1.5">
                <Label>Con beca</Label>
                <Selector
                  value={programaId}
                  onChange={cambia(setProgramaId)}
                  opciones={[
                    { value: TODOS, label: "Cualquiera / sin filtro" },
                    ...programas.map((p) => ({ value: p.id, label: p.nombre })),
                  ]}
                  ariaLabel="Beca"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Año</Label>
                <Selector
                  value={anio}
                  onChange={cambia(setAnio)}
                  opciones={[{ value: TODOS, label: "Todos" }, ...anios.map((a) => ({ value: String(a), label: String(a) }))]}
                  ariaLabel="Año de la beca"
                />
              </div>
              {(programaId !== TODOS || anio !== TODOS) && (
                <label className="col-span-2 flex items-center gap-2 text-sm">
                  <Checkbox checked={soloActivas} onCheckedChange={(v) => cambia(setSoloActivas)(!!v)} />
                  Solo becas activas
                </label>
              )}
            </div>
          )}
          {seminarios.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2 flex flex-col gap-1.5">
                <Label>Inscriptos al seminario</Label>
                <Selector
                  value={edicionId}
                  onChange={(v) => {
                    cambia(setEdicionId)(v);
                    setComisionId(TODOS);
                  }}
                  opciones={[
                    { value: TODOS, label: "Sin filtro" },
                    ...seminarios.map((s) => ({ value: s.id, label: s.nombre })),
                  ]}
                  ariaLabel="Edición del seminario"
                />
              </div>
              {edicion && (
                <>
                  <Selector
                    value={comisionId}
                    onChange={cambia(setComisionId)}
                    opciones={[
                      { value: TODOS, label: "Todas las comisiones" },
                      ...edicion.comisiones.map((c) => ({ value: c.id, label: c.nombre })),
                    ]}
                    ariaLabel="Comisión"
                  />
                  <Selector
                    value={resultado}
                    onChange={cambia(setResultado)}
                    opciones={[
                      { value: TODOS, label: "Cualquier resultado" },
                      { value: "aprobados", label: "Aprobaron todo" },
                      { value: "con_pendientes", label: "Con materias pendientes" },
                    ]}
                    ariaLabel="Resultado"
                  />
                </>
              )}
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="env-lista">O pegar una lista de DNIs o mails</Label>
            <Textarea
              id="env-lista"
              value={lista}
              onChange={(e) => cambia(setLista)(e.target.value)}
              rows={3}
              placeholder="Uno por línea, o separados por coma. Se combina con los filtros de arriba."
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="env-desc">Nombre de la tanda (opcional)</Label>
            <Input
              id="env-desc"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Ej.: Inicio del seminario · febrero 2027"
              maxLength={200}
            />
          </div>
          <Button onClick={verDestinatarios} disabled={buscando || !plantillaId}>
            <Users className="size-4" />
            {buscando ? "Buscando…" : "Ver a quiénes les llega"}
          </Button>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3">
        {!vista ? (
          <Card>
            <CardContent className="text-muted-foreground p-6 text-sm">
              Elegí la plantilla y a quiénes, y tocá &ldquo;Ver a quiénes les llega&rdquo;. Antes de
              enviar vas a ver cuántos son, quiénes no tienen mail y cómo le llega a uno de ellos.
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-col gap-2 p-4">
                <p className="text-lg font-semibold">
                  {vista.total - vista.sinEmail} alumno{vista.total - vista.sinEmail === 1 ? "" : "s"}
                </p>
                {vista.sinEmail > 0 && (
                  <p className="flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-300">
                    <TriangleAlert className="size-4" />
                    {vista.sinEmail} no tiene{vista.sinEmail === 1 ? "" : "n"} mail cargado y no van a recibirlo.
                  </p>
                )}
                {vista.demasiados && (
                  <p className="text-sm text-red-700">Son demasiados: acotá el filtro.</p>
                )}
                <ul className="text-muted-foreground text-sm">
                  {vista.muestra.map((m, i) => (
                    <li key={i}>
                      {m.nombre} · {m.email ?? <em>sin mail</em>}
                    </li>
                  ))}
                  {vista.total > vista.muestra.length && <li>… y {vista.total - vista.muestra.length} más</li>}
                </ul>
              </CardContent>
            </Card>
            {vista.ejemplo && (
              <div className="bg-card rounded-lg border">
                <div className="border-b px-4 py-2 text-sm">
                  <div className="text-muted-foreground">Así le llega a {vista.ejemplo.para}</div>
                  <div className="font-medium">{vista.ejemplo.asunto}</div>
                </div>
                <div
                  className="max-h-[360px] overflow-y-auto bg-white p-4"
                  // HTML generado por textoAHtml: todo el texto ya viene escapado.
                  dangerouslySetInnerHTML={{ __html: vista.ejemplo.html }}
                />
                {vista.ejemplo.faltantes.length > 0 && (
                  <p className="border-t bg-amber-50 px-4 py-2 text-xs text-amber-900">
                    Quedan vacías: {vista.ejemplo.faltantes.join(", ")}
                  </p>
                )}
              </div>
            )}
            {puedeEditar ? (
              <Button
                size="lg"
                onClick={enviar}
                disabled={enviando || vista.demasiados || vista.total - vista.sinEmail === 0}
              >
                <Send className="size-4" />
                {enviando ? "Encolando…" : `Enviar a ${vista.total - vista.sinEmail}`}
              </Button>
            ) : (
              <p className="text-muted-foreground text-sm">Tu permiso en Mails es de solo lectura.</p>
            )}
          </>
        )}
      </div>
      {dialogoConfirmar}
    </div>
  );
}

export type EdicionParaFiltro = { id: string; nombre: string; comisiones: { id: string; nombre: string }[] };
