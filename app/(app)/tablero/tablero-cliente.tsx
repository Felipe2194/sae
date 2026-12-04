"use client";

import { mensajeDeError } from "@/lib/errores";
import {
  useState,
  useMemo,
  useEffect,
  useTransition,
  useOptimistic,
} from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Plus,
  X,
  ListFilter,
  Archive,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
} from "@dnd-kit/core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TareaCardItem } from "./tarea-card";
import { NuevaTareaDialog } from "./nueva-tarea-dialog";
import { TareaModal } from "./tarea-modal";
import { TareaArchivadaFila } from "./tarea-archivada-fila";
import {
  moverEstadoTarea,
  fetchTareasArchivadas,
  restaurarTarea,
} from "./actions";
import { puedeMoverEstadoTarea } from "./permisos";
import type { TareaCard, AreaOption, ViajeOption, UsuarioOption } from "./page";

const COLUMNAS = [
  { estado: "por_hacer", titulo: "Por hacer" },
  { estado: "en_progreso", titulo: "En progreso" },
  { estado: "hecha", titulo: "Hecha" },
] as const;

// Botón "avanzar estado" en la card (alternativa al drag-and-drop, para
// mobile donde arrastrar es incómodo): Por hacer → En progreso → Hecha,
// un paso a la vez. No hay "siguiente" desde Hecha.
const SIGUIENTE_ESTADO: Record<string, string | undefined> = {
  por_hacer: "en_progreso",
  en_progreso: "hecha",
};

const PRIORIDAD_OPTS = [
  { value: "alta", label: "Alta" },
  { value: "media", label: "Media" },
  { value: "baja", label: "Baja" },
];

const ORDEN_PRIORIDAD: Record<string, number> = { alta: 0, media: 1, baja: 2 };

// Alta arriba de todo, después media, después baja — se reaplica cada vez
// que se arma una columna (incluido tras mover una tarea por drag-and-drop)
// para que la jerarquía nunca dependa de en qué posición del array haya
// quedado la tarea movida. Sort estable: dentro de una misma prioridad se
// respeta el orden que ya traía (el de la consulta original).
function porPrioridad(a: TareaCard, b: TareaCard) {
  return (ORDEN_PRIORIDAD[a.prioridad] ?? 1) - (ORDEN_PRIORIDAD[b.prioridad] ?? 1);
}

type Filtros = {
  misTareas: boolean;
  areaId: string;
  viajeId: string;
  categoria: string;
  prioridad: string;
  responsableId: string;
};

const FILTROS_VACIOS: Filtros = {
  misTareas: false,
  areaId: "",
  viajeId: "",
  categoria: "",
  prioridad: "",
  responsableId: "",
};

// "Sin proyecto": tareas cotidianas sin area_id — sentinel distinto de ""
// (que significa "todas") en el filtro de Proyecto. Mismo criterio para el
// filtro de Viaje.
const SIN_PROYECTO = "_sin_proyecto";
const SIN_VIAJE = "_sin_viaje";

const CATEGORIA_OPTS = [
  { value: "deportes", label: "Deportes" },
  { value: "becas", label: "Becas" },
  { value: "institucional", label: "Institucional" },
  { value: "cultura", label: "Cultura" },
  { value: "academico", label: "Académico" },
  { value: "general", label: "General" },
];

type Props = {
  tareas: TareaCard[];
  areas: AreaOption[];
  viajes: ViajeOption[];
  usuarios: UsuarioOption[];
  currentUserId: string;
  rol: string;
};

function Columna({
  estado,
  titulo,
  tareas,
  hayFiltros,
  colapsada,
  onToggleColapsar,
  onAbrirModal,
  onAvanzar,
  currentUserId,
  rol,
}: {
  estado: string;
  titulo: string;
  tareas: TareaCard[];
  hayFiltros: boolean;
  colapsada: boolean;
  onToggleColapsar: () => void;
  onAbrirModal: (t: TareaCard) => void;
  onAvanzar: (t: TareaCard) => void;
  currentUserId: string;
  rol: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: estado });

  if (colapsada) {
    // Franja angosta — el droppable sigue activo para poder soltar una
    // tarea acá sin tener que expandir la columna primero. En el celular
    // las columnas van una abajo de la otra, así que colapsada es una barra
    // horizontal a todo el ancho (toda la barra expande); en compu, una
    // franja vertical al costado.
    return (
      <div
        ref={setNodeRef}
        className={`flex w-full shrink-0 items-center rounded-xl border transition-colors md:w-[52px] md:flex-col md:gap-3 md:py-3 ${
          isOver ? "bg-primary/5 ring-primary/20 ring-1" : "bg-muted/30"
        }`}
      >
        <button
          onClick={onToggleColapsar}
          className="text-muted-foreground hover:text-foreground flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left transition-colors md:w-auto md:justify-center md:p-1"
          aria-label={`Expandir columna ${titulo}`}
        >
          <ChevronsRight className="hidden size-4 md:block" />
          <span className="text-foreground text-sm font-medium md:hidden">{titulo}</span>
          <Badge variant="outline" className="md:hidden">
            {tareas.length}
          </Badge>
          <ChevronDown className="ml-auto size-4 md:hidden" />
        </button>
        <Badge variant="outline" className="hidden md:inline-flex">
          {tareas.length}
        </Badge>
        <span className="text-muted-foreground mt-1 hidden text-sm font-medium whitespace-nowrap [writing-mode:vertical-rl] md:block">
          {titulo}
        </span>
      </div>
    );
  }

  return (
    <div className="bg-muted/30 flex min-w-0 flex-1 flex-col gap-3 rounded-2xl p-2 transition-all duration-200">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-medium">{titulo}</h2>
          <Badge variant="outline">{tareas.length}</Badge>
        </div>
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onToggleColapsar}
            aria-label={`Colapsar columna ${titulo}`}
          >
            <ChevronsLeft className="hidden size-4 md:block" />
            <ChevronUp className="size-4 md:hidden" />
          </Button>
        </div>
      </div>

      <div
        ref={setNodeRef}
        // Antes crecía con la cantidad de tareas y empujaba la página entera
        // hacia abajo — con muchas tareas había que scrollear toda la
        // pantalla (header y sidebar incluidos) para ver las últimas de una
        // columna. Con una altura acotada + scroll propio, cada columna
        // muestra de entrada las que entran y el resto se navega adentro de
        // la columna, sin mover el resto de la pantalla. dnd-kit auto-scrollea
        // este contenedor solo al arrastrar cerca de su borde.
        className={`flex min-h-[80px] max-h-[calc(100svh-22rem)] flex-col gap-2 overflow-y-auto rounded-lg transition-colors ${
          isOver ? "bg-primary/5 ring-primary/20 ring-1" : ""
        }`}
      >
        {tareas.map((t) => (
          <TareaCardItem
            key={t.id}
            tarea={t}
            onClick={() => onAbrirModal(t)}
            onAvanzar={() => onAvanzar(t)}
            puedeMover={puedeMoverEstadoTarea(t, currentUserId, rol)}
          />
        ))}
        {tareas.length === 0 && (
          <p className="text-muted-foreground px-3 py-4 text-center text-xs">
            {hayFiltros ? "Sin resultados" : "Sin tareas"}
          </p>
        )}
      </div>
    </div>
  );
}

const LS_COLUMNAS_COLAPSADAS = "tablero-columnas-colapsadas";

export function TableroCliente({
  tareas: tareasIniciales,
  areas,
  viajes,
  usuarios,
  currentUserId,
  rol,
}: Props) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [optimisticTareas, moverOptimista] = useOptimistic(
    tareasIniciales,
    (
      state,
      { tareaId, nuevoEstado }: { tareaId: string; nuevoEstado: string },
    ) =>
      state.map((t) => (t.id === tareaId ? { ...t, estado: nuevoEstado } : t)),
  );
  const [selectedTarea, setSelectedTarea] = useState<TareaCard | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [dragError, setDragError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [showArchivadas, setShowArchivadas] = useState(false);
  const [archivadas, setArchivadas] = useState<TareaCard[] | null>(null);
  const [hayMasArchivadas, setHayMasArchivadas] = useState(false);
  const [cargandoArchivadas, startArchivadasTransition] = useTransition();

  // Preferencia personal de UI, no dato de la organización — se guarda en
  // localStorage, no en la base. Arranca vacío (igual en server y cliente,
  // sin mismatch de hidratación) y se hidrata desde localStorage recién
  // después de montar.
  const [colapsadas, setColapsadas] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LS_COLUMNAS_COLAPSADAS);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage no existe en el server: este setState solo puede correr después de montar, es justo lo que evita el mismatch de hidratación (ver comentario más arriba).
      if (raw) setColapsadas(new Set(JSON.parse(raw)));
    } catch {
      // localStorage no disponible o valor corrupto — se queda con columnas expandidas.
    }
  }, []);

  function toggleColapsada(estado: string) {
    setColapsadas((prev) => {
      const next = new Set(prev);
      if (next.has(estado)) next.delete(estado);
      else next.add(estado);
      try {
        window.localStorage.setItem(
          LS_COLUMNAS_COLAPSADAS,
          JSON.stringify([...next]),
        );
      } catch {
        // localStorage no disponible — la preferencia no persiste, pero no rompe nada.
      }
      return next;
    });
  }

  // Atajo desde el buscador global (Cmd/Ctrl+K → "Nueva tarea"): /tablero?nueva=1
  useEffect(() => {
    if (searchParams.get("nueva") === "1") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza con un sistema externo real (el query param de la URL, seteado por el buscador global), no es estado derivable en el render.
      setDialogOpen(true);
      router.replace("/tablero");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo debe correr cuando cambia el query param
  }, [searchParams]);

  // Atajo desde "Mis tareas de hoy" (/hoy): /tablero?tarea=<id> abre esa
  // tarea directo, sin que la persona tenga que buscarla en las columnas.
  // Si el id no existe más en tareasIniciales (se archivó, la borraron) no
  // pasa nada — solo se limpia el query param.
  useEffect(() => {
    const tareaId = searchParams.get("tarea");
    if (!tareaId) return;
    const tarea = tareasIniciales.find((t) => t.id === tareaId);
    if (tarea) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mismo criterio que el efecto de "nueva" arriba: sincroniza con el query param de la URL.
      setSelectedTarea(tarea);
      setModalOpen(true);
    }
    router.replace("/tablero");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo debe correr cuando cambia el query param
  }, [searchParams]);

  useEffect(() => {
    if (!dragError) return;
    const id = setTimeout(() => setDragError(null), 4000);
    return () => clearTimeout(id);
  }, [dragError]);

  const tareas = optimisticTareas;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );

  const hayFiltros =
    filtros.misTareas ||
    !!filtros.areaId ||
    !!filtros.viajeId ||
    !!filtros.categoria ||
    !!filtros.prioridad ||
    !!filtros.responsableId;

  const tareasFiltradas = useMemo(() => {
    return tareas.filter((t) => {
      if (filtros.misTareas && t.responsable_id !== currentUserId) return false;
      if (filtros.areaId === SIN_PROYECTO) {
        if (t.area_id !== null) return false;
      } else if (filtros.areaId && t.area_id !== filtros.areaId) {
        return false;
      }
      if (filtros.viajeId === SIN_VIAJE) {
        if (t.viaje_id !== null) return false;
      } else if (filtros.viajeId && t.viaje_id !== filtros.viajeId) {
        return false;
      }
      if (filtros.categoria && t.area_categoria !== filtros.categoria)
        return false;
      if (filtros.prioridad && t.prioridad !== filtros.prioridad) return false;
      if (filtros.responsableId && t.responsable_id !== filtros.responsableId)
        return false;
      return true;
    });
  }, [tareas, filtros, currentUserId]);

  const activeTarea = activeDragId
    ? (tareas.find((t) => t.id === activeDragId) ?? null)
    : null;

  function set<K extends keyof Filtros>(key: K, value: Filtros[K]) {
    setFiltros((prev) => ({ ...prev, [key]: value }));
  }

  function limpiar() {
    setFiltros(FILTROS_VACIOS);
  }

  // Lo aplicado, para mostrarlo como etiquetas al lado del botón de filtros.
  const filtrosActivos: { clave: keyof Filtros; etiqueta: string }[] = [];
  if (filtros.misTareas) filtrosActivos.push({ clave: "misTareas", etiqueta: "Mis tareas" });
  if (filtros.areaId) {
    filtrosActivos.push({
      clave: "areaId",
      etiqueta:
        filtros.areaId === SIN_PROYECTO
          ? "Sin proyecto"
          : (areas.find((a) => a.id === filtros.areaId)?.nombre ?? "Proyecto"),
    });
  }
  if (filtros.viajeId) {
    filtrosActivos.push({
      clave: "viajeId",
      etiqueta:
        filtros.viajeId === SIN_VIAJE
          ? "Sin viaje"
          : (viajes.find((v) => v.id === filtros.viajeId)?.nombre ?? "Viaje"),
    });
  }
  if (filtros.categoria) {
    filtrosActivos.push({
      clave: "categoria",
      etiqueta: CATEGORIA_OPTS.find((c) => c.value === filtros.categoria)?.label ?? "Categoría",
    });
  }
  if (filtros.prioridad) {
    filtrosActivos.push({
      clave: "prioridad",
      etiqueta: `Prioridad ${PRIORIDAD_OPTS.find((p) => p.value === filtros.prioridad)?.label.toLowerCase() ?? ""}`.trim(),
    });
  }
  if (filtros.responsableId) {
    filtrosActivos.push({
      clave: "responsableId",
      etiqueta: usuarios.find((u) => u.id === filtros.responsableId)?.nombre ?? "Responsable",
    });
  }

  function quitarFiltro(clave: keyof Filtros) {
    setFiltros((prev) => ({ ...prev, [clave]: FILTROS_VACIOS[clave] }));
  }

  function abrirNueva() {
    setDialogOpen(true);
  }

  function abrirModal(tarea: TareaCard) {
    setSelectedTarea(tarea);
    setModalOpen(true);
  }

  function toggleArchivadas() {
    const next = !showArchivadas;
    setShowArchivadas(next);
    if (next && archivadas === null) {
      startArchivadasTransition(async () => {
        const { tareas, hayMas } = await fetchTareasArchivadas();
        setArchivadas(tareas);
        setHayMasArchivadas(hayMas);
      });
    }
  }

  function cargarMasArchivadas() {
    startArchivadasTransition(async () => {
      const { tareas, hayMas } = await fetchTareasArchivadas(archivadas?.length ?? 0);
      // Por si alguna se restauró o archivó entre una página y la otra.
      setArchivadas((prev) => {
        const vistas = new Set((prev ?? []).map((t) => t.id));
        return [...(prev ?? []), ...tareas.filter((t) => !vistas.has(t.id))];
      });
      setHayMasArchivadas(hayMas);
    });
  }

  function handleRestaurarArchivada(tareaId: string) {
    setArchivadas((prev) => prev?.filter((t) => t.id !== tareaId) ?? prev);
    startArchivadasTransition(async () => {
      await restaurarTarea(tareaId);
    });
  }

  function moverTarea(tareaId: string, nuevoEstado: string) {
    startTransition(async () => {
      moverOptimista({ tareaId, nuevoEstado });
      try {
        await moverEstadoTarea(tareaId, nuevoEstado);
      } catch (err) {
        // La card ya volvió sola a su columna (useOptimistic revierte al
        // asentarse la transición sin que tareasIniciales haya cambiado) —
        // esto solo avisa por qué no se movió.
        setDragError(
          mensajeDeError(err, "No se pudo mover la tarea."),
        );
      }
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over) return;
    const tareaId = active.id as string;
    const nuevoEstado = over.id as string;
    const tarea = tareas.find((t) => t.id === tareaId);
    if (!tarea || tarea.estado === nuevoEstado) return;
    if (!puedeMoverEstadoTarea(tarea, currentUserId, rol)) return;
    moverTarea(tareaId, nuevoEstado);
  }

  function avanzarEstado(tarea: TareaCard) {
    const siguiente = SIGUIENTE_ESTADO[tarea.estado];
    if (!siguiente) return;
    if (!puedeMoverEstadoTarea(tarea, currentUserId, rol)) return;
    moverTarea(tarea.id, siguiente);
  }

  return (
    <>
      {dragError && (
        <div className="bg-card fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-4 py-2.5 text-sm shadow-lg">
          {dragError}
        </div>
      )}

      {/* ── Barra de filtros ──────────────────────────────────────────────── */}
      {/* Todos los filtros viven dentro del botón con el ícono de filtro (un
          popover): la fila de selects ocupaba mucho y en el celular había
          que scrollearla de costado. Lo que está aplicado se ve como
          etiquetas al lado del botón, cada una con su X. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant={hayFiltros ? "secondary" : "outline"}
                size="sm"
                className="h-8 gap-1.5 text-xs"
              />
            }
            aria-label={
              hayFiltros
                ? `Filtros (${filtrosActivos.length} aplicados)`
                : "Filtros"
            }
          >
            <ListFilter className="size-3.5" />
            Filtros
            {hayFiltros && (
              <span className="bg-primary text-primary-foreground flex size-4 items-center justify-center rounded-full text-[10px] leading-none font-bold">
                {filtrosActivos.length}
              </span>
            )}
          </PopoverTrigger>
          <PopoverContent
            align="start"
            sideOffset={6}
            className="bg-card flex w-72 flex-col gap-3 rounded-xl border p-3 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Filtrar tareas</span>
              {hayFiltros && (
                <button
                  type="button"
                  onClick={limpiar}
                  className="text-muted-foreground hover:text-foreground text-xs underline-offset-2 hover:underline"
                >
                  Limpiar todo
                </button>
              )}
            </div>

            <Button
              variant={filtros.misTareas ? "default" : "outline"}
              size="sm"
              className="h-8 w-full text-xs"
              onClick={() => set("misTareas", !filtros.misTareas)}
            >
              Solo mis tareas
            </Button>

            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">Proyecto</span>
              <Select
                value={filtros.areaId || "_all"}
                onValueChange={(v) => set("areaId", !v || v === "_all" ? "" : v)}
                items={{
                  _all: "Todos los proyectos",
                  [SIN_PROYECTO]: "Sin proyecto",
                  ...Object.fromEntries(areas.map((a) => [a.id, a.nombre])),
                }}
              >
                <SelectTrigger className="h-8 w-full text-xs" aria-label="Proyecto">
                  <SelectValue className="truncate" />
                </SelectTrigger>
                <SelectContent className="max-h-56 min-w-[260px]">
                  <SelectItem value="_all">Todos los proyectos</SelectItem>
                  <SelectItem value={SIN_PROYECTO}>Sin proyecto</SelectItem>
                  {areas.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      <span className="flex items-center gap-2">
                        <span
                          className="inline-block size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: a.color }}
                        />
                        <span className="block max-w-[190px] truncate">{a.nombre}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {viajes.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground text-xs">Viaje</span>
                <Select
                  value={filtros.viajeId || "_all"}
                  onValueChange={(v) => set("viajeId", !v || v === "_all" ? "" : v)}
                  items={{
                    _all: "Todos los viajes",
                    [SIN_VIAJE]: "Sin viaje",
                    ...Object.fromEntries(viajes.map((v) => [v.id, v.nombre])),
                  }}
                >
                  <SelectTrigger className="h-8 w-full text-xs" aria-label="Viaje">
                    <SelectValue className="truncate" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56 min-w-[260px]">
                    <SelectItem value="_all">Todos los viajes</SelectItem>
                    <SelectItem value={SIN_VIAJE}>Sin viaje</SelectItem>
                    {viajes.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        <span className="block max-w-[220px] truncate">{v.nombre}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-muted-foreground text-xs">Categoría</span>
                <Select
                  value={filtros.categoria || "_all"}
                  onValueChange={(v) => set("categoria", !v || v === "_all" ? "" : v)}
                  items={{
                    _all: "Todas",
                    ...Object.fromEntries(CATEGORIA_OPTS.map((c) => [c.value, c.label])),
                  }}
                >
                  <SelectTrigger className="h-8 w-full text-xs" aria-label="Categoría">
                    <SelectValue className="truncate" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56 min-w-[170px]">
                    <SelectItem value="_all">Todas</SelectItem>
                    {CATEGORIA_OPTS.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-muted-foreground text-xs">Prioridad</span>
                <Select
                  value={filtros.prioridad || "_all"}
                  onValueChange={(v) => set("prioridad", !v || v === "_all" ? "" : v)}
                  items={{
                    _all: "Todas",
                    ...Object.fromEntries(PRIORIDAD_OPTS.map((p) => [p.value, p.label])),
                  }}
                >
                  <SelectTrigger className="h-8 w-full text-xs" aria-label="Prioridad">
                    <SelectValue className="truncate" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    <SelectItem value="_all">Todas</SelectItem>
                    {PRIORIDAD_OPTS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">Responsable</span>
              <Select
                value={filtros.responsableId || "_all"}
                onValueChange={(v) => set("responsableId", !v || v === "_all" ? "" : v)}
                items={{
                  _all: "Todos",
                  ...Object.fromEntries(usuarios.map((u) => [u.id, u.nombre])),
                }}
              >
                <SelectTrigger className="h-8 w-full text-xs" aria-label="Responsable">
                  <SelectValue className="truncate" />
                </SelectTrigger>
                <SelectContent className="max-h-56 min-w-[220px]">
                  <SelectItem value="_all">Todos</SelectItem>
                  {usuarios.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      <span className="block max-w-[190px] truncate">{u.nombre}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </PopoverContent>
        </Popover>

        {filtrosActivos.map((f) => (
          <Badge
            key={f.clave}
            variant="secondary"
            className="h-7 max-w-48 gap-1 pr-1 text-xs font-normal"
          >
            <span className="truncate">{f.etiqueta}</span>
            <button
              type="button"
              onClick={() => quitarFiltro(f.clave)}
              aria-label={`Quitar filtro ${f.etiqueta}`}
              className="hover:bg-foreground/10 flex size-4 shrink-0 items-center justify-center rounded-full"
            >
              <X className="size-3" />
            </button>
          </Badge>
        ))}

        <div className="ml-auto flex items-center gap-3">
          {hayFiltros && (
            <span className="text-muted-foreground text-xs">
              {`${tareasFiltradas.length} tarea${tareasFiltradas.length !== 1 ? "s" : ""}`}
            </span>
          )}
          <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={abrirNueva}>
            <Plus className="size-3.5" />
            Nueva tarea
          </Button>
        </div>
      </div>

      {/* ── Kanban ────────────────────────────────────────────────────────── */}
      <DndContext
        sensors={sensors}
        onDragStart={({ active }) => setActiveDragId(active.id as string)}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveDragId(null)}
      >
        <div className="flex flex-col gap-4 md:flex-row">
          {COLUMNAS.map((col) => {
            const tareasColumna = tareasFiltradas
              .filter((t) => t.estado === col.estado)
              .sort(porPrioridad);
            return (
              <Columna
                key={col.estado}
                estado={col.estado}
                titulo={col.titulo}
                tareas={tareasColumna}
                hayFiltros={hayFiltros}
                colapsada={colapsadas.has(col.estado)}
                onToggleColapsar={() => toggleColapsada(col.estado)}
                onAbrirModal={abrirModal}
                onAvanzar={avanzarEstado}
                currentUserId={currentUserId}
                rol={rol}
              />
            );
          })}
        </div>

        <DragOverlay>
          {activeTarea && (
            <div className="rotate-[1.5deg] opacity-90 shadow-2xl">
              <TareaCardItem tarea={activeTarea} onClick={() => {}} />
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {/* ── Archivadas ────────────────────────────────────────────────────── */}
      <div className="mt-6 border-t pt-4">
        <button
          onClick={toggleArchivadas}
          className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-xs"
        >
          <Archive className="size-3.5" />
          {showArchivadas ? "Ocultar archivadas" : "Ver tareas archivadas"}
        </button>
        {showArchivadas && (
          <div className="mt-3 flex flex-col gap-1.5">
            {archivadas === null ? (
              <p className="text-muted-foreground text-xs">Cargando...</p>
            ) : archivadas.length === 0 ? (
              <p className="text-muted-foreground text-xs">
                No hay tareas archivadas.
              </p>
            ) : (
              archivadas.map((t) => (
                <TareaArchivadaFila
                  key={t.id}
                  tarea={t}
                  onAbrir={() => abrirModal(t)}
                  onRestaurar={() => handleRestaurarArchivada(t.id)}
                />
              ))
            )}
            {archivadas !== null && hayMasArchivadas && (
              <button
                onClick={cargarMasArchivadas}
                disabled={cargandoArchivadas}
                className="text-muted-foreground hover:text-foreground mt-1 self-start text-xs underline-offset-2 hover:underline disabled:opacity-50"
              >
                {cargandoArchivadas ? "Cargando…" : "Cargar más"}
              </button>
            )}
          </div>
        )}
      </div>

      <NuevaTareaDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        areas={areas}
        usuarios={usuarios}
      />

      {selectedTarea && (
        <TareaModal
          key={selectedTarea.id}
          tarea={selectedTarea}
          areas={areas}
          usuarios={usuarios}
          currentUserId={currentUserId}
          rol={rol}
          open={modalOpen}
          onOpenChange={(v) => {
            setModalOpen(v);
            if (!v) setSelectedTarea(null);
          }}
        />
      )}
    </>
  );
}
