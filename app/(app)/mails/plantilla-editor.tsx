"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Send, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Selector } from "@/components/features/selector";
import { armarMail, type MailArmado } from "@/lib/mails/armar";
import { ErrorDePlantilla } from "@/lib/mails/plantilla";
import {
  ALUMNO_EJEMPLO,
  CONTEXTO_EJEMPLO_MODULO,
  MODULOS_MAIL,
  contextoAlumno,
  variablesDe,
  type AlumnoMail,
  type ModuloMail,
} from "@/lib/mails/variables";
import { buscarAlumnos, enviarPrueba, guardarPlantilla } from "./actions";
import type { Plantilla } from "./tipos";

export function PlantillaEditor({
  plantilla,
  puedeEditar,
  miEmail,
  onClose,
}: {
  plantilla: Plantilla | null;
  puedeEditar: boolean;
  miEmail: string;
  onClose: () => void;
}) {
  const [nombre, setNombre] = useState(plantilla?.nombre ?? "");
  const [modulo, setModulo] = useState<ModuloMail>(plantilla?.modulo ?? "general");
  const [asunto, setAsunto] = useState(plantilla?.asunto ?? "");
  const [cuerpo, setCuerpo] = useState(plantilla?.cuerpo ?? "Hola {{nombre}}:\n\n");
  const [alumno, setAlumno] = useState<AlumnoMail>(ALUMNO_EJEMPLO);
  const [guardando, startGuardar] = useTransition();
  const [probando, startProbar] = useTransition();
  const cuerpoRef = useRef<HTMLTextAreaElement>(null);
  const soloLectura = !puedeEditar;

  // Vista previa en vivo, con el mismo armado que el envío real.
  const vista = useMemo((): { mail: MailArmado } | { error: string } => {
    try {
      return {
        mail: armarMail(
          { asunto, cuerpo },
          { ...CONTEXTO_EJEMPLO_MODULO[modulo], ...contextoAlumno(alumno) },
        ),
      };
    } catch (e) {
      return { error: e instanceof ErrorDePlantilla ? e.message : "La plantilla tiene un error." };
    }
  }, [asunto, cuerpo, modulo, alumno]);

  function insertar(texto: string) {
    const el = cuerpoRef.current;
    if (!el || soloLectura) return;
    const ini = el.selectionStart ?? cuerpo.length;
    const fin = el.selectionEnd ?? cuerpo.length;
    const nuevo = cuerpo.slice(0, ini) + texto + cuerpo.slice(fin);
    setCuerpo(nuevo);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(ini + texto.length, ini + texto.length);
    });
  }

  function guardar() {
    startGuardar(async () => {
      const r = await guardarPlantilla(plantilla?.id ?? null, { nombre, modulo, asunto, cuerpo });
      if ("error" in r) toast.error(r.error);
      else {
        toast.success("Plantilla guardada.");
        onClose();
      }
    });
  }

  function probar() {
    startProbar(async () => {
      const r = await enviarPrueba(
        { asunto, cuerpo, modulo },
        alumno.id === ALUMNO_EJEMPLO.id ? null : alumno.id,
      );
      if ("error" in r) toast.error(r.error);
      else toast.success(`Prueba en camino a ${r.destinatario}. Queda en el Registro.`);
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{plantilla ? plantilla.nombre : "Nueva plantilla"}</DialogTitle>
          <DialogDescription>
            Escribí el mail una sola vez. Las variables se completan con los datos de cada alumno y los
            bloques {"{{#si}}"} cambian el texto según su situación.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 lg:grid-cols-2">
          {/* ── Edición ── */}
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pl-nombre">Nombre (interno)</Label>
                <Input
                  id="pl-nombre"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  disabled={soloLectura}
                  maxLength={120}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Módulo</Label>
                <Selector
                  value={modulo}
                  onChange={(v) => setModulo(v as ModuloMail)}
                  opciones={MODULOS_MAIL}
                  ariaLabel="Módulo"
                  disabled={soloLectura}
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pl-asunto">Asunto</Label>
              <Input
                id="pl-asunto"
                value={asunto}
                onChange={(e) => setAsunto(e.target.value)}
                disabled={soloLectura}
                maxLength={300}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pl-cuerpo">Cuerpo</Label>
              <Textarea
                id="pl-cuerpo"
                ref={cuerpoRef}
                value={cuerpo}
                onChange={(e) => setCuerpo(e.target.value)}
                disabled={soloLectura}
                rows={16}
                className="font-mono text-[13px]"
              />
              <p className="text-muted-foreground text-xs">
                Línea en blanco = párrafo nuevo · **texto** = negrita · los links quedan clickeables.
              </p>
            </div>

            <div className="rounded-lg border p-3">
              <p className="mb-2 text-sm font-medium">Variables</p>
              {variablesDe(modulo).map((g) => (
                <div key={g.grupo} className="mb-2">
                  <p className="text-muted-foreground mb-1 text-xs">{g.grupo}</p>
                  <div className="flex flex-wrap gap-1">
                    {g.variables.map((v) => (
                      <button
                        key={v.nombre}
                        type="button"
                        title={v.descripcion}
                        onClick={() => insertar(v.ejemplo)}
                        disabled={soloLectura}
                        className="bg-muted hover:bg-muted/70 rounded px-1.5 py-0.5 font-mono text-xs"
                      >
                        {v.nombre}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <details className="text-muted-foreground mt-1 text-xs">
                <summary className="cursor-pointer">Cómo armar partes que cambian</summary>
                <pre className="bg-muted mt-2 overflow-x-auto rounded p-2 whitespace-pre-wrap">
                  {`{{#si legajo}}Tu legajo es {{legajo}}.{{/si}}
{{#si no legajo}}Todavía no tenés legajo.{{/si}}
{{#si condicion == "aprobado"}}Aprobaste{{sino}}No aprobaste{{/si}}
{{#cada materias}}
- {{materia}}: {{condicion}}
{{/cada}}`}
                </pre>
              </details>
            </div>
          </div>

          {/* ── Vista previa ── */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label>Vista previa con</Label>
              <BuscadorAlumno alumno={alumno} onElegir={setAlumno} />
            </div>
            <div className="bg-card rounded-lg border">
              {"error" in vista ? (
                <div className="flex items-start gap-2 p-4 text-sm text-red-700 dark:text-red-300">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                  {vista.error}
                </div>
              ) : (
                <>
                  <div className="border-b px-4 py-2 text-sm">
                    <div className="text-muted-foreground">
                      Para: {alumno.email || "(sin mail: no se le enviaría)"}
                    </div>
                    <div className="font-medium">{vista.mail.asunto || "(sin asunto)"}</div>
                  </div>
                  <div
                    className="max-h-[420px] overflow-y-auto bg-white p-4 dark:bg-white"
                    // HTML generado por textoAHtml: todo el texto ya viene escapado.
                    dangerouslySetInnerHTML={{ __html: vista.mail.html }}
                  />
                  {vista.mail.faltantes.length > 0 && (
                    <div className="flex items-start gap-2 border-t bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                      <span>
                        Estas variables no existen para este módulo y van a quedar vacías:{" "}
                        <strong>{vista.mail.faltantes.join(", ")}</strong>
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
            {modulo !== "general" && (
              <p className="text-muted-foreground text-xs">
                Los datos de {modulo === "seminario" ? "Seminario" : "Becas"} de la vista previa son de
                ejemplo; al enviar se usan los reales de cada alumno.
              </p>
            )}
          </div>
        </div>

        {puedeEditar && (
          <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
            <Button variant="outline" onClick={probar} disabled={probando || "error" in vista}>
              <Send className="size-4" />
              {probando ? "Enviando…" : `Enviarme una prueba${miEmail ? ` (${miEmail})` : ""}`}
            </Button>
            <Button onClick={guardar} disabled={guardando || "error" in vista}>
              {guardando ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function BuscadorAlumno({ alumno, onElegir }: { alumno: AlumnoMail; onElegir: (a: AlumnoMail) => void }) {
  const [q, setQ] = useState("");
  const [resultados, setResultados] = useState<AlumnoMail[]>([]);
  const [buscando, startBuscar] = useTransition();

  function buscar(texto: string) {
    setQ(texto);
    if (texto.trim().length < 2) {
      setResultados([]);
      return;
    }
    startBuscar(async () => setResultados(await buscarAlumnos(texto)));
  }

  return (
    <div className="flex flex-col gap-1">
      <Input
        value={q}
        onChange={(e) => buscar(e.target.value)}
        placeholder={
          alumno.id === ALUMNO_EJEMPLO.id
            ? "Alumno de ejemplo · buscá uno real por apellido, DNI o legajo"
            : `${alumno.apellido}, ${alumno.nombre} · buscá otro`
        }
      />
      {q.trim().length >= 2 && (
        <div className="max-h-48 w-full overflow-y-auto rounded-md border">
          {buscando && resultados.length === 0 ? (
            <p className="text-muted-foreground p-2 text-sm">Buscando…</p>
          ) : resultados.length === 0 ? (
            <p className="text-muted-foreground p-2 text-sm">Sin resultados.</p>
          ) : (
            resultados.map((a) => (
              <button
                key={a.id}
                type="button"
                className="hover:bg-muted block w-full px-3 py-1.5 text-left text-sm"
                onClick={() => {
                  onElegir(a);
                  setQ("");
                  setResultados([]);
                }}
              >
                {a.apellido}, {a.nombre}{" "}
                <span className="text-muted-foreground">· DNI {a.dni}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
