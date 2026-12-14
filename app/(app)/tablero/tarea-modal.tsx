"use client";

import { mensajeDeError } from "@/lib/errores";
import { useState, useTransition, useEffect } from "react";
import { toast } from "sonner";
import {
  Archive,
  ArchiveRestore,
  Plus,
  X,
  Send,
  Loader2,
  History,
  Paperclip,
  ExternalLink,
  Flag,
  Settings,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { UserAvatar } from "@/components/features/user-avatar";
import { AsignadosPicker } from "@/components/features/asignados-picker";
import { DriveIcon, esUrlDrive } from "@/components/features/drive-icon";
import {
  actualizarTarea,
  archivarTarea,
  restaurarTarea,
  fetchTareaDetalle,
  fetchTareaLog,
  crearSubtarea,
  toggleSubtarea,
  eliminarSubtarea,
  crearComentario,
  eliminarComentario,
  crearAdjunto,
  eliminarAdjunto,
  fetchAdjuntos,
} from "./actions";
import { DrivePickerButton } from "./drive-picker-button";
import { puedeMoverEstadoTarea } from "./permisos";
import type { TareaCard, AreaOption, UsuarioOption } from "./page";
import type { SubtareaRow, ComentarioRow, LogRow, AdjuntoRow } from "./actions";

const TIPO_OPTS = [
  { value: "tarea", label: "Tarea" },
  { value: "evento", label: "Evento" },
  { value: "entrega", label: "Entrega" },
  { value: "reunion", label: "Reunión" },
];

function extraerDriveFileId(url: string): string | null {
  const m = url.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  return m ? m[1] : null;
}

const PRIORIDAD_OPTS = [
  { value: "baja", label: "Baja" },
  { value: "media", label: "Media" },
  { value: "alta", label: "Alta" },
];

const ESTADO_OPTS = [
  { value: "por_hacer", label: "Por hacer" },
  { value: "en_progreso", label: "En progreso" },
  { value: "hecha", label: "Hecha" },
];

const REPETIR_OPTS = [
  { value: "_nunca", label: "No se repite" },
  { value: "diaria", label: "Todos los días" },
  { value: "semanal", label: "Todas las semanas" },
  { value: "mensual", label: "Todos los meses" },
];

// Base UI necesita `items` para poder mostrar la etiqueta del valor
// seleccionado sin haber abierto el popup todavía (si no, muestra el value crudo).
const TIPO_ITEMS = Object.fromEntries(TIPO_OPTS.map((o) => [o.value, o.label]));
const PRIORIDAD_ITEMS = Object.fromEntries(
  PRIORIDAD_OPTS.map((o) => [o.value, o.label]),
);
const ESTADO_ITEMS = Object.fromEntries(
  ESTADO_OPTS.map((o) => [o.value, o.label]),
);
const REPETIR_ITEMS = Object.fromEntries(
  REPETIR_OPTS.map((o) => [o.value, o.label]),
);

// bg-* para el punto de color en el <Select> de prioridad (ahí no compite
// con ningún otro punto de color, así que el punto es legible tal cual).
const PRIORIDAD_COLOR: Record<string, string> = {
  baja: "bg-slate-300",
  media: "bg-amber-400",
  alta: "bg-red-500",
};

// text-* para el ícono de bandera del header: un punto ahí se confundía con
// el punto de color del proyecto (área) que aparece al lado.
const PRIORIDAD_TEXT_COLOR: Record<string, string> = {
  baja: "text-slate-300",
  media: "text-amber-500",
  alta: "text-red-500",
};

function formatRelativo(fechaISO: string): string {
  const ahora = new Date();
  const fecha = new Date(fechaISO);
  const diffMs = ahora.getTime() - fecha.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "ahora";
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `hace ${diffH}h`;
  const diffD = Math.floor(diffH / 24);
  return `hace ${diffD}d`;
}

// Solo se usa para tareas tipo "reunion" — la duración reusa
// duracion_estimada_hs (ver crearReunion en admin/actions.ts).
function horaFinReunion(horaInicio: string, duracionHs: number | null): string {
  const inicio = horaInicio.slice(0, 5);
  if (!duracionHs) return `${inicio} hs`;
  const [h, m] = horaInicio.split(":").map(Number);
  const totalMin = h * 60 + m + Math.round(duracionHs * 60);
  const fin = `${String(Math.floor(totalMin / 60) % 24).padStart(2, "0")}:${String(totalMin % 60).padStart(2, "0")}`;
  return `${inicio} – ${fin} hs`;
}

type Props = {
  tarea: TareaCard;
  areas: AreaOption[];
  usuarios: UsuarioOption[];
  currentUserId: string;
  rol: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function TareaModal({
  tarea,
  areas,
  usuarios,
  currentUserId,
  rol,
  open,
  onOpenChange,
}: Props) {
  const puedeMoverEstado = puedeMoverEstadoTarea(tarea, currentUserId, rol);
  // Título y descripción quedan fijos desde que se crea la tarea — no hay UI
  // para editarlos acá (ver tarea-modal.tsx history / pedido original). El
  // resto de los campos solo los edita quien creó la tarea (o un
  // administrador) desde el panel que abre la ruedita del header; alguien
  // asignado que no sea el creador solo puede cambiar el Estado, desde su
  // propia ruedita reducida.
  const esCreador = tarea.creada_por === currentUserId;
  const esAdmin = rol === "administrador";
  const puedeEditarTodo = esCreador || esAdmin;
  const puedeEditarSoloEstado = !puedeEditarTodo && puedeMoverEstado;
  const [panelEdicionAbierto, setPanelEdicionAbierto] = useState(false);
  const [panelEstadoAbierto, setPanelEstadoAbierto] = useState(false);

  // ── Form state ──────────────────────────────────────────────────────────────
  const [tipo, setTipo] = useState(tarea.tipo);
  const [prioridad, setPrioridad] = useState(tarea.prioridad);
  const [areaId, setAreaId] = useState(tarea.area_id);
  const [responsableId, setResponsableId] = useState(
    tarea.responsable_id ?? "",
  );
  const [asignadosIds, setAsignadosIds] = useState<string[]>(
    tarea.asignados.map((a) => a.id),
  );
  const [fechaVencimiento, setFechaVencimiento] = useState(
    tarea.fecha_vencimiento ?? "",
  );
  const [estado, setEstado] = useState(tarea.estado);
  const [duracionEstimada, setDuracionEstimada] = useState(
    tarea.duracion_estimada_hs != null
      ? String(tarea.duracion_estimada_hs)
      : "",
  );
  const [duracionReal, setDuracionReal] = useState(
    tarea.duracion_real_hs != null ? String(tarea.duracion_real_hs) : "",
  );
  const [repetir, setRepetir] = useState(
    tarea.recurrencia?.frecuencia ?? "_nunca",
  );
  const [paraTodos, setParaTodos] = useState(tarea.para_todos);

  // ── Detalle (subtareas + comentarios + adjuntos + log) ──────────────────────
  const [subtareas, setSubtareas] = useState<SubtareaRow[]>([]);
  const [comentarios, setComentarios] = useState<ComentarioRow[]>([]);
  const [adjuntos, setAdjuntos] = useState<AdjuntoRow[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [loadingDetalle, setLoadingDetalle] = useState(false);

  // ── Adjunto nuevo ───────────────────────────────────────────────────────────
  const [nuevoAdjNombre, setNuevoAdjNombre] = useState("");
  const [nuevoAdjUrl, setNuevoAdjUrl] = useState("");
  const [showAdjForm, setShowAdjForm] = useState(false);
  const [isPendingAdj, startAdj] = useTransition();
  const [previewAbierto, setPreviewAbierto] = useState<string | null>(null);

  // ── Acciones ─────────────────────────────────────────────────────────────
  const [isPendingSave, startSave] = useTransition();
  const [isPendingDelete, startDelete] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);
  const [errorArchivar, setErrorArchivar] = useState<string | null>(null);

  // ── Subtarea nueva ──────────────────────────────────────────────────────────
  const [nuevaSubtarea, setNuevaSubtarea] = useState("");
  const [isPendingSubtarea, startSubtarea] = useTransition();

  // ── Comentario nuevo ────────────────────────────────────────────────────────
  const [nuevoComentario, setNuevoComentario] = useState("");
  const [isPendingComentario, startComentario] = useTransition();

  // Fetch detalle on open
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch de detalle al abrir el panel
    setLoadingDetalle(true);
    Promise.all([
      fetchTareaDetalle(tarea.id),
      fetchAdjuntos(tarea.id),
      // El historial expone valores de campos que a quien no puede editar
      // todo se le oculta en el resto del modal — no tiene sentido pedirlo
      // (ni mandarlo por la red) si no se va a mostrar.
      puedeEditarTodo ? fetchTareaLog(tarea.id) : Promise.resolve([]),
    ])
      .then(([{ subtareas, comentarios }, adjRows, logRows]) => {
        setSubtareas(subtareas);
        setComentarios(comentarios);
        setAdjuntos(adjRows);
        setLog(logRows);
      })
      .finally(() => setLoadingDetalle(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- puedeEditarTodo depende de props estables (tarea.creada_por, currentUserId, rol), no cambia mientras el modal está abierto
  }, [open, tarea.id]);

  function handleAddAdjunto(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoAdjNombre.trim() || !nuevoAdjUrl.trim()) return;
    startAdj(async () => {
      try {
        await crearAdjunto(tarea.id, {
          nombre: nuevoAdjNombre.trim(),
          url: nuevoAdjUrl.trim(),
        });
        const updated = await fetchAdjuntos(tarea.id);
        setAdjuntos(updated);
        setNuevoAdjNombre("");
        setNuevoAdjUrl("");
        setShowAdjForm(false);
      } catch (err) {
        toast.error(
          mensajeDeError(err, "No se pudo agregar el adjunto."),
        );
      }
    });
  }

  function handleDeleteAdjunto(adjId: string) {
    startAdj(async () => {
      await eliminarAdjunto(adjId);
      setAdjuntos((prev) => prev.filter((a) => a.id !== adjId));
    });
  }

  function handlePickDrive(archivo: { nombre: string; url: string }) {
    startAdj(async () => {
      await crearAdjunto(tarea.id, archivo);
      const updated = await fetchAdjuntos(tarea.id);
      setAdjuntos(updated);
    });
  }

  function handleSave() {
    setErrorGuardado(null);
    startSave(async () => {
      try {
        // El estado previo para los chequeos de permiso y el log de
        // auditoría lo lee la propia action desde la base — no se manda
        // desde acá (ver comentario en actualizarTarea, tablero/actions.ts).
        await actualizarTarea(tarea.id, {
          titulo: tarea.titulo,
          descripcion: tarea.descripcion,
          tipo,
          prioridad,
          area_id: areaId,
          responsable_id: responsableId || null,
          asignados_ids: asignadosIds,
          fecha_vencimiento: fechaVencimiento || null,
          estado,
          duracion_estimada_hs: duracionEstimada.trim()
            ? Number(duracionEstimada)
            : null,
          duracion_real_hs: duracionReal.trim() ? Number(duracionReal) : null,
          recurrencia:
            repetir === "_nunca"
              ? null
              : { frecuencia: repetir as "diaria" | "semanal" | "mensual" },
          para_todos: paraTodos,
        });
        setPanelEdicionAbierto(false);
        onOpenChange(false);
      } catch (err) {
        setErrorGuardado(
          mensajeDeError(err, "No se pudo guardar el cambio."),
        );
      }
    });
  }

  function handleCancelarEdicion() {
    setTipo(tarea.tipo);
    setPrioridad(tarea.prioridad);
    setAreaId(tarea.area_id);
    setResponsableId(tarea.responsable_id ?? "");
    setAsignadosIds(tarea.asignados.map((a) => a.id));
    setFechaVencimiento(tarea.fecha_vencimiento ?? "");
    setEstado(tarea.estado);
    setDuracionEstimada(
      tarea.duracion_estimada_hs != null
        ? String(tarea.duracion_estimada_hs)
        : "",
    );
    setDuracionReal(
      tarea.duracion_real_hs != null ? String(tarea.duracion_real_hs) : "",
    );
    setRepetir(tarea.recurrencia?.frecuencia ?? "_nunca");
    setParaTodos(tarea.para_todos);
    setErrorGuardado(null);
    setPanelEdicionAbierto(false);
  }

  // Guardado acotado para quien solo puede cambiar el Estado (asignado que
  // no es el creador ni administrador): manda el resto de los campos tal
  // cual están en `tarea` para que la action los detecte sin cambios (ver
  // `soloCambioDeEstado` en actualizarTarea, tablero/actions.ts) y no exija
  // el permiso de gestión de proyecto que ese chequeo dispara.
  function handleGuardarEstado() {
    setErrorGuardado(null);
    startSave(async () => {
      try {
        await actualizarTarea(tarea.id, {
          titulo: tarea.titulo,
          descripcion: tarea.descripcion,
          tipo: tarea.tipo,
          prioridad: tarea.prioridad,
          area_id: tarea.area_id,
          responsable_id: tarea.responsable_id,
          asignados_ids: tarea.asignados.map((a) => a.id),
          fecha_vencimiento: tarea.fecha_vencimiento,
          estado,
          duracion_estimada_hs: tarea.duracion_estimada_hs,
          duracion_real_hs: tarea.duracion_real_hs,
          recurrencia: tarea.recurrencia,
          para_todos: tarea.para_todos,
        });
        setPanelEstadoAbierto(false);
        onOpenChange(false);
      } catch (err) {
        setErrorGuardado(
          mensajeDeError(err, "No se pudo guardar el cambio."),
        );
      }
    });
  }

  function handleArchivar() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    startDelete(async () => {
      try {
        await archivarTarea(tarea.id);
        onOpenChange(false);
      } catch (err) {
        setErrorArchivar(
          mensajeDeError(err, "No se pudo archivar la tarea."),
        );
        setConfirmDelete(false);
      }
    });
  }

  function handleRestaurar() {
    startDelete(async () => {
      try {
        await restaurarTarea(tarea.id);
        onOpenChange(false);
      } catch (err) {
        setErrorArchivar(
          mensajeDeError(err, "No se pudo restaurar la tarea."),
        );
      }
    });
  }

  function handleAddSubtarea(e: React.FormEvent) {
    e.preventDefault();
    const t = nuevaSubtarea.trim();
    if (!t) return;
    const optimista: SubtareaRow = {
      id: crypto.randomUUID(),
      titulo: t,
      hecha: false,
      orden: subtareas.length,
    };
    setSubtareas((prev) => [...prev, optimista]);
    setNuevaSubtarea("");
    startSubtarea(async () => {
      await crearSubtarea(tarea.id, t);
      // Refresh real data
      fetchTareaDetalle(tarea.id).then(({ subtareas }) =>
        setSubtareas(subtareas),
      );
    });
  }

  function handleToggleSubtarea(s: SubtareaRow) {
    setSubtareas((prev) =>
      prev.map((x) => (x.id === s.id ? { ...x, hecha: !x.hecha } : x)),
    );
    startSubtarea(() => toggleSubtarea(s.id, !s.hecha));
  }

  function handleDeleteSubtarea(id: string) {
    setSubtareas((prev) => prev.filter((x) => x.id !== id));
    startSubtarea(() => eliminarSubtarea(id));
  }

  function handleAddComentario(e: React.FormEvent) {
    e.preventDefault();
    const c = nuevoComentario.trim();
    if (!c) return;
    const optimista: ComentarioRow = {
      id: crypto.randomUUID(),
      contenido: c,
      autor_nombre: "Vos",
      autor_avatar_color: null,
      creado_en: new Date().toISOString(),
      es_propio: true,
    };
    setComentarios((prev) => [...prev, optimista]);
    setNuevoComentario("");
    startComentario(async () => {
      await crearComentario(tarea.id, c);
      fetchTareaDetalle(tarea.id).then(({ comentarios }) =>
        setComentarios(comentarios),
      );
    });
  }

  function handleDeleteComentario(id: string) {
    setComentarios((prev) => prev.filter((x) => x.id !== id));
    startComentario(() => eliminarComentario(id));
  }

  const hechas = subtareas.filter((s) => s.hecha).length;
  const area = areas.find((a) => a.id === areaId);

  const AREA_ITEMS = {
    _none: "Sin proyecto",
    ...Object.fromEntries(areas.map((a) => [a.id, a.nombre])),
  };
  const RESPONSABLE_ITEMS = {
    _none: "Sin asignar",
    ...Object.fromEntries(usuarios.map((u) => [u.id, u.nombre])),
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[85dvh] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        showCloseButton={false}
      >
        {/* Header */}
        <DialogHeader className="shrink-0 gap-2 border-b px-5 pt-5 pb-3">
          <div className="flex items-start justify-between gap-3 pr-1">
            <div className="flex flex-wrap items-center gap-2">
              {puedeEditarTodo && (
                <>
                  <Flag
                    className={`mt-0.5 size-3.5 shrink-0 ${PRIORIDAD_TEXT_COLOR[prioridad] ?? "text-slate-300"}`}
                    fill="currentColor"
                    aria-label={`Prioridad ${prioridad}`}
                  />
                  {area && (
                    <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: area.color }}
                      />
                      {area.nombre}
                    </span>
                  )}
                  <Badge variant="secondary" className="text-xs">
                    {TIPO_OPTS.find((t) => t.value === tipo)?.label ?? tipo}
                  </Badge>
                </>
              )}
              {(puedeEditarTodo || puedeEditarSoloEstado) && (
                <Badge
                  variant={estado === "hecha" ? "default" : "outline"}
                  className="text-xs"
                >
                  {ESTADO_OPTS.find((e) => e.value === estado)?.label ?? estado}
                </Badge>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {puedeEditarTodo && (
                <button
                  onClick={() => setPanelEdicionAbierto((v) => !v)}
                  className={`hover:bg-muted rounded-md p-1 transition-colors ${panelEdicionAbierto ? "bg-muted" : ""}`}
                  aria-label="Editar tarea"
                  title="Editar tarea"
                >
                  <Settings className="size-4" />
                </button>
              )}
              {puedeEditarSoloEstado && (
                <button
                  onClick={() => setPanelEstadoAbierto((v) => !v)}
                  className={`hover:bg-muted rounded-md p-1 transition-colors ${panelEstadoAbierto ? "bg-muted" : ""}`}
                  aria-label="Cambiar estado"
                  title="Cambiar estado"
                >
                  <Settings className="size-4" />
                </button>
              )}
              <button
                onClick={() => onOpenChange(false)}
                className="hover:bg-muted rounded-md p-1 transition-colors"
                aria-label="Cerrar"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
          <DialogTitle className="text-left text-base leading-snug font-semibold">
            {tarea.titulo}
          </DialogTitle>
          {tarea.creada_por_nombre && (
            <p className="text-muted-foreground text-xs">
              Creada por{" "}
              <span className="text-foreground font-medium">
                {tarea.creada_por_nombre}
              </span>
            </p>
          )}
        </DialogHeader>

        {/* Scrollable body */}
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          {tarea.descripcion && (
            <p className="text-foreground/90 text-sm leading-snug whitespace-pre-wrap">
              {tarea.descripcion}
            </p>
          )}

          {/* Panel de edición completo — solo quien creó la tarea (o administrador) */}
          {puedeEditarTodo && panelEdicionAbierto && (
            <div className="bg-muted/30 flex flex-col gap-3 rounded-lg border p-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Tipo</Label>
                  <Select
                    value={tipo}
                    onValueChange={(v) => setTipo(v ?? "")}
                    items={TIPO_ITEMS}
                  >
                    <SelectTrigger className="h-8 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TIPO_OPTS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Prioridad</Label>
                  <Select
                    value={prioridad}
                    onValueChange={(v) => setPrioridad(v ?? "")}
                    items={PRIORIDAD_ITEMS}
                  >
                    <SelectTrigger className="h-8 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PRIORIDAD_OPTS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          <span className="flex items-center gap-2">
                            <span
                              className={`size-2 rounded-full ${PRIORIDAD_COLOR[o.value]}`}
                            />
                            {o.label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Proyecto</Label>
                  <Select
                    value={areaId ?? "_none"}
                    onValueChange={(v) =>
                      setAreaId(!v || v === "_none" ? null : v)
                    }
                    items={AREA_ITEMS}
                  >
                    <SelectTrigger className="h-8 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Sin proyecto</SelectItem>
                      {areas.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          <span className="flex items-center gap-1.5">
                            <span
                              className="size-2 rounded-full"
                              style={{ backgroundColor: a.color }}
                            />
                            {a.nombre}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Responsable</Label>
                  <Select
                    value={responsableId || "_none"}
                    onValueChange={(v) =>
                      setResponsableId(!v || v === "_none" ? "" : v)
                    }
                    items={RESPONSABLE_ITEMS}
                    disabled={paraTodos}
                  >
                    <SelectTrigger className="h-8 w-full">
                      <SelectValue placeholder="Sin asignar" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Sin asignar</SelectItem>
                      {usuarios.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <label className="hover:bg-muted/50 -mx-2 flex cursor-pointer items-start gap-2.5 rounded-md p-2">
                <Checkbox
                  checked={paraTodos}
                  onCheckedChange={(checked) => {
                    const v = checked === true;
                    setParaTodos(v);
                    if (v) {
                      setResponsableId("");
                      setAsignadosIds([]);
                    }
                  }}
                  className="mt-0.5"
                />
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">
                    Tarea para todo el equipo
                  </span>
                  <span className="text-muted-foreground text-xs">
                    Sin responsable fijo — aparece en el /hoy de cualquiera y la
                    puede tomar el primero que llegue.
                  </span>
                </div>
              </label>

              {!paraTodos && (
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Colaboradores</Label>
                  <AsignadosPicker
                    usuarios={usuarios}
                    selectedIds={asignadosIds}
                    onChange={setAsignadosIds}
                    placeholder="Sin colaboradores adicionales"
                    permitirTodos
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Estado</Label>
                  <Select
                    value={estado}
                    onValueChange={(v) => setEstado(v ?? "")}
                    items={ESTADO_ITEMS}
                    disabled={!puedeMoverEstado}
                  >
                    <SelectTrigger className="h-8 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ESTADO_OPTS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!puedeMoverEstado && (
                    <p className="text-muted-foreground text-[11px]">
                      Solo quien está asignado (o administrador) puede
                      cambiarlo.
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Fecha de vencimiento</Label>
                  <Input
                    type="date"
                    value={fechaVencimiento}
                    onChange={(e) => setFechaVencimiento(e.target.value)}
                    className="h-8"
                  />
                  {tarea.tipo === "reunion" && tarea.hora_inicio && (
                    <p className="text-muted-foreground text-[11px]">
                      {horaFinReunion(
                        tarea.hora_inicio,
                        tarea.duracion_estimada_hs,
                      )}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Repetir</Label>
                  <Select
                    value={repetir}
                    onValueChange={(v) => setRepetir(v ?? "_nunca")}
                    items={REPETIR_ITEMS}
                  >
                    <SelectTrigger className="h-8 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {REPETIR_OPTS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {repetir !== "_nunca" && !fechaVencimiento && (
                    <p className="text-muted-foreground text-[11px]">
                      Necesita fecha de vencimiento para generar la próxima.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Horas estimadas</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder="—"
                    value={duracionEstimada}
                    onChange={(e) => setDuracionEstimada(e.target.value)}
                    className="h-8"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Horas reales</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder="—"
                    value={duracionReal}
                    onChange={(e) => setDuracionReal(e.target.value)}
                    className="h-8"
                  />
                </div>
              </div>

              <div className="flex flex-col items-start gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    onClick={handleSave}
                    disabled={isPendingSave}
                    size="sm"
                  >
                    {isPendingSave ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="size-3.5 animate-spin" />
                        Guardando...
                      </span>
                    ) : (
                      "Guardar cambios"
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleCancelarEdicion}
                    disabled={isPendingSave}
                  >
                    Cancelar
                  </Button>
                </div>
                {errorGuardado && (
                  <p className="text-destructive text-xs">{errorGuardado}</p>
                )}
              </div>
            </div>
          )}

          {/* Panel reducido — solo Estado, para quien está asignado pero no creó la tarea */}
          {puedeEditarSoloEstado && panelEstadoAbierto && (
            <div className="bg-muted/30 flex flex-col gap-3 rounded-lg border p-3">
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs">Estado</Label>
                <Select
                  value={estado}
                  onValueChange={(v) => setEstado(v ?? "")}
                  items={ESTADO_ITEMS}
                >
                  <SelectTrigger className="h-8 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ESTADO_OPTS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col items-start gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    onClick={handleGuardarEstado}
                    disabled={isPendingSave}
                    size="sm"
                  >
                    {isPendingSave ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="size-3.5 animate-spin" />
                        Guardando...
                      </span>
                    ) : (
                      "Guardar cambios"
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEstado(tarea.estado);
                      setErrorGuardado(null);
                      setPanelEstadoAbierto(false);
                    }}
                    disabled={isPendingSave}
                  >
                    Cancelar
                  </Button>
                </div>
                {errorGuardado && (
                  <p className="text-destructive text-xs">{errorGuardado}</p>
                )}
              </div>
            </div>
          )}

          <Separator />

          {/* Subtareas */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">
                Subtareas
                {subtareas.length > 0 && (
                  <span className="text-muted-foreground ml-1.5 font-normal">
                    {hechas}/{subtareas.length}
                  </span>
                )}
              </h3>
            </div>

            {loadingDetalle ? (
              <div className="text-muted-foreground flex items-center gap-2 text-sm">
                <Loader2 className="size-3.5 animate-spin" />
                Cargando...
              </div>
            ) : (
              <>
                {subtareas.length > 0 && (
                  <div className="flex flex-col gap-1">
                    {subtareas.map((s) => (
                      <div
                        key={s.id}
                        className="group hover:bg-muted/50 flex items-center gap-2.5 rounded-md px-1 py-1"
                      >
                        <Checkbox
                          checked={s.hecha}
                          onCheckedChange={() => handleToggleSubtarea(s)}
                          className="shrink-0"
                        />
                        <span
                          className={`flex-1 text-sm leading-snug ${s.hecha ? "text-muted-foreground line-through" : ""}`}
                        >
                          {s.titulo}
                        </span>
                        <button
                          onClick={() => handleDeleteSubtarea(s.id)}
                          className="text-muted-foreground hover:text-destructive opacity-0 transition-opacity group-hover:opacity-100"
                          aria-label="Eliminar subtarea"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={handleAddSubtarea}
                  className="flex items-center gap-2"
                >
                  <Input
                    value={nuevaSubtarea}
                    onChange={(e) => setNuevaSubtarea(e.target.value)}
                    placeholder="Agregar subtarea..."
                    className="h-8 flex-1 text-sm"
                    disabled={isPendingSubtarea}
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Agregar subtarea"
                    disabled={!nuevaSubtarea.trim() || isPendingSubtarea}
                  >
                    <Plus className="size-3.5" />
                  </Button>
                </form>
              </>
            )}
          </div>

          <Separator />

          {/* Adjuntos */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-medium">
                <Paperclip className="text-muted-foreground size-3.5" />
                Adjuntos
                {adjuntos.length > 0 && (
                  <span className="text-muted-foreground ml-0.5 font-normal">
                    {adjuntos.length}
                  </span>
                )}
              </h3>
              <div className="flex items-center gap-3">
                <DrivePickerButton onPicked={handlePickDrive} />
                <button
                  onClick={() => setShowAdjForm((v) => !v)}
                  className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs transition-colors"
                >
                  <Plus className="size-3" />
                  Enlace
                </button>
              </div>
            </div>

            {showAdjForm && (
              <form onSubmit={handleAddAdjunto} className="flex flex-col gap-2">
                <input
                  value={nuevoAdjNombre}
                  onChange={(e) => setNuevoAdjNombre(e.target.value)}
                  placeholder="Nombre del enlace"
                  className="border-input bg-background focus:ring-ring h-8 rounded-md border px-3 text-sm outline-none focus:ring-1"
                  required
                />
                <input
                  value={nuevoAdjUrl}
                  onChange={(e) => setNuevoAdjUrl(e.target.value)}
                  placeholder="https://..."
                  type="url"
                  className="border-input bg-background focus:ring-ring h-8 rounded-md border px-3 text-sm outline-none focus:ring-1"
                  required
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAdjForm(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" size="sm" disabled={isPendingAdj}>
                    Agregar
                  </Button>
                </div>
              </form>
            )}

            {adjuntos.length > 0 && (
              <div className="flex flex-col gap-1.5">
                {adjuntos.map((a) => {
                  const driveFileId = extraerDriveFileId(a.url);
                  const esDrive = esUrlDrive(a.url);
                  return (
                    <div key={a.id} className="flex flex-col gap-1.5">
                      <div className="group hover:bg-muted/50 flex items-center gap-2 rounded-md border px-3 py-2 transition-colors">
                        {esDrive ? (
                          <DriveIcon className="size-3.5 shrink-0" />
                        ) : (
                          <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
                        )}
                        <a
                          href={a.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 truncate text-sm hover:underline"
                        >
                          {a.nombre}
                        </a>
                        {driveFileId && (
                          <button
                            onClick={() =>
                              setPreviewAbierto((prev) =>
                                prev === a.id ? null : a.id,
                              )
                            }
                            className="text-muted-foreground hover:text-foreground shrink-0 text-xs"
                          >
                            {previewAbierto === a.id ? "Ocultar" : "Ver"}
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteAdjunto(a.id)}
                          className="text-muted-foreground hover:text-destructive opacity-0 transition-opacity group-hover:opacity-100"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                      {driveFileId && previewAbierto === a.id && (
                        <iframe
                          src={`https://drive.google.com/file/d/${driveFileId}/preview`}
                          className="w-full rounded-md border"
                          height={300}
                          allow="autoplay"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <Separator />

          {/* Comentarios */}
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-medium">
              Comentarios
              {comentarios.length > 0 && (
                <span className="text-muted-foreground ml-1.5 font-normal">
                  {comentarios.length}
                </span>
              )}
            </h3>

            {!loadingDetalle && comentarios.length > 0 && (
              <div className="flex flex-col gap-3">
                {comentarios.map((c) => (
                  <div key={c.id} className="group flex gap-2.5">
                    <UserAvatar
                      nombre={c.autor_nombre}
                      avatarColor={c.autor_avatar_color}
                      size="sm"
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-xs font-medium">
                          {c.autor_nombre}
                        </span>
                        <span className="text-muted-foreground text-[11px]">
                          {formatRelativo(c.creado_en)}
                        </span>
                        {c.es_propio && (
                          <button
                            onClick={() => handleDeleteComentario(c.id)}
                            className="text-muted-foreground hover:text-destructive ml-auto opacity-0 transition-opacity group-hover:opacity-100"
                            aria-label="Eliminar comentario"
                          >
                            <X className="size-3" />
                          </button>
                        )}
                      </div>
                      <p className="text-foreground/90 mt-0.5 text-sm leading-snug whitespace-pre-wrap">
                        {c.contenido}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddComentario} className="flex gap-2">
              <Textarea
                value={nuevoComentario}
                onChange={(e) => setNuevoComentario(e.target.value)}
                placeholder="Escribí un comentario..."
                rows={2}
                className="min-h-0 flex-1 text-sm"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handleAddComentario(e as unknown as React.FormEvent);
                  }
                }}
                disabled={isPendingComentario}
              />
              <Button
                type="submit"
                variant="outline"
                size="icon-sm"
                className="self-end"
                disabled={!nuevoComentario.trim() || isPendingComentario}
                aria-label="Enviar comentario"
              >
                <Send className="size-3.5" />
              </Button>
            </form>
          </div>

          {/* Historial — solo quien puede editar todos los campos, ya que
              incluye cambios de campos que a los demás se les oculta */}
          {puedeEditarTodo && log.length > 0 && (
            <>
              <Separator />
              <div className="flex flex-col gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-medium">
                  <History className="text-muted-foreground size-3.5" />
                  Historial
                </h3>
                <div className="flex flex-col gap-1.5">
                  {log.map((entry) => (
                    <div
                      key={entry.id}
                      className="text-muted-foreground flex gap-2 text-xs"
                    >
                      <span className="shrink-0">
                        {formatRelativo(entry.creado_en)}
                      </span>
                      <span className="text-foreground/70 shrink-0 font-medium">
                        {entry.autor_nombre ?? "Sistema"}
                      </span>
                      <span>
                        cambió{" "}
                        <span className="font-medium">{entry.campo}</span>
                      </span>
                      {entry.valor_antes && (
                        <span className="truncate">
                          de{" "}
                          <span className="line-through opacity-60">
                            {entry.valor_antes}
                          </span>{" "}
                          a{" "}
                          <span className="text-foreground/80 font-medium">
                            {entry.valor_despues}
                          </span>
                        </span>
                      )}
                      {!entry.valor_antes && entry.valor_despues && (
                        <span>
                          →{" "}
                          <span className="text-foreground/80 font-medium">
                            {entry.valor_despues}
                          </span>
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer with archive — solo quien puede editar todos los campos */}
        {puedeEditarTodo && (
          <div className="flex shrink-0 items-center justify-end gap-3 border-t px-5 py-3">
            {errorArchivar && (
              <p className="text-destructive mr-auto text-xs">
                {errorArchivar}
              </p>
            )}
            {tarea.archivada ? (
              <Button
                variant="outline"
                size="sm"
                onClick={handleRestaurar}
                disabled={isPendingDelete}
              >
                <ArchiveRestore className="size-3.5" />
                {isPendingDelete ? "Restaurando..." : "Restaurar tarea"}
              </Button>
            ) : confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground text-sm">
                  ¿Confirmar archivado?
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleArchivar}
                  disabled={isPendingDelete}
                >
                  {isPendingDelete ? "Archivando..." : "Confirmar"}
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                onClick={handleArchivar}
              >
                <Archive className="size-3.5" />
                Archivar tarea
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
