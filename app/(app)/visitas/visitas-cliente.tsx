"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, CalendarCheck, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { UserAvatarStack } from "@/components/features/user-avatar";
import { VisitaDialog } from "./visita-dialog";
import { ColegiosCliente } from "./colegios-cliente";
import { PresenciaEquipo } from "./presencia-equipo";
import { ConfirmarVisitaButton } from "./confirmar-visita-button";
import { labelEstadoVisita, puedeConfirmarse } from "./tipos";
import { ESTADO_PUNTO, TipoVisitaChip, formatHora } from "./visita-estilos";
import { cn } from "@/lib/utils";
import type { ColegioFila, PresenciaFila, UsuarioOption, VisitaFila } from "./page";

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

function diaSemana(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return DIAS[new Date(a, m - 1, d).getDay()];
}

const DIAS_LARGOS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function fechaLarga(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return `${DIAS_LARGOS[new Date(a, m - 1, d).getDay()]} ${d} de ${MESES[m - 1]}`;
}

// Tarjeta "Hoy": lo primero que se ve al entrar (pensada sobre todo para el
// celular, donde la tabla de abajo queda larga). Cada visita es un bloque
// grande y tocable que abre la edición.
function VisitasDeHoy({
  visitas,
  hoy,
  proxima,
  onAbrir,
}: {
  visitas: VisitaFila[];
  hoy: string;
  proxima: VisitaFila | undefined;
  onAbrir: (v: VisitaFila) => void;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarDays className="text-primary size-4" />
          Hoy
          <span className="text-muted-foreground text-sm font-normal">
            · {fechaLarga(hoy)}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {visitas.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No hay visitas para hoy.
            {proxima && (
              <>
                {" "}La próxima:{" "}
                <button
                  type="button"
                  onClick={() => onAbrir(proxima)}
                  className="text-foreground font-medium underline-offset-2 hover:underline"
                >
                  {diaSemana(proxima.fecha)} {formatFecha(proxima.fecha)}
                  {proxima.hora_inicio && ` ${formatHora(proxima.hora_inicio)}`} · {proxima.colegio_nombre}
                </button>
              </>
            )}
          </p>
        ) : (
          visitas.map((v) => (
            // div con role=button (no <button>): adentro va el botón
            // "Realizada", y un botón no puede contener otro.
            <div
              key={v.id}
              role="button"
              tabIndex={0}
              onClick={() => onAbrir(v)}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  onAbrir(v);
                }
              }}
              className={cn(
                "hover:bg-muted/50 flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-colors sm:gap-4",
                v.estado === "cancelado" && "opacity-50",
              )}
            >
              <div className="w-16 shrink-0 border-r pr-3 text-center sm:w-20">
                <p className="text-2xl leading-none font-bold tabular-nums">
                  {v.hora_inicio ? formatHora(v.hora_inicio) : "—"}
                </p>
                {v.hora_fin && (
                  <p className="text-muted-foreground mt-1 text-xs tabular-nums">
                    a {formatHora(v.hora_fin)}
                  </p>
                )}
              </div>
              <div className="min-w-0 flex-1">
                {/* Hasta dos líneas: en el celular, cortado en una sola quedaba
                    "Instituto …" y no se sabía qué colegio era. */}
                <p className={cn("line-clamp-2 font-semibold break-words", v.estado === "cancelado" && "line-through")}>
                  {v.colegio_nombre}
                </p>
                {v.ciudad && <p className="text-muted-foreground truncate text-xs">{v.ciudad}</p>}
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <TipoVisitaChip tipo={v.tipo} />
                  <span className="text-muted-foreground flex items-center gap-1 text-xs">
                    <span className={cn("size-1.5 rounded-full", ESTADO_PUNTO[v.estado])} />
                    {labelEstadoVisita(v.estado)}
                  </span>
                </div>
              </div>
              {v.integrantes.length > 0 && (
                <div
                  className={cn(
                    "shrink-0",
                    // En el celular no entran avatares y botón a la vez.
                    puedeConfirmarse(v, hoy) && "hidden sm:block",
                  )}
                >
                  <UserAvatarStack usuarios={v.integrantes} size="sm" max={3} />
                </div>
              )}
              {/* En el celular solo el ícono: con el texto "Realizada" la
                  columna del medio quedaba tan angosta que el chip del tipo
                  ("Nos visitan") se metía debajo del botón. */}
              {puedeConfirmarse(v, hoy) && (
                <>
                  <ConfirmarVisitaButton visitaId={v.id} compacto className="sm:hidden" />
                  <ConfirmarVisitaButton visitaId={v.id} className="hidden sm:inline-flex" />
                </>
              )}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

const PAGINA = 8;

type Pestaña = "proximas" | "realizadas" | "todas";

const PESTAÑAS: { value: Pestaña; label: string }[] = [
  { value: "proximas", label: "Próximas" },
  { value: "realizadas", label: "Realizadas" },
  { value: "todas", label: "Todas" },
];

function formatFecha(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

type Props = {
  visitas: VisitaFila[];
  visitasHoy: VisitaFila[];
  hoy: string;
  colegios: ColegioFila[];
  usuarios: UsuarioOption[];
  presencia: PresenciaFila[];
  anio: number;
  anios: number[];
  // Visita a abrir en edición al entrar (link desde la tarjeta de /hoy).
  abrirVisitaId?: string;
};

export function VisitasCliente({
  visitas,
  visitasHoy,
  hoy,
  colegios,
  usuarios,
  presencia,
  anio,
  anios,
  abrirVisitaId,
}: Props) {
  const router = useRouter();
  const [visitaInicial] = useState(() =>
    abrirVisitaId
      ? (visitasHoy.find((v) => v.id === abrirVisitaId) ??
        visitas.find((v) => v.id === abrirVisitaId))
      : undefined,
  );
  const [dialogOpen, setDialogOpen] = useState(visitaInicial !== undefined);
  const [editando, setEditando] = useState<VisitaFila | undefined>(visitaInicial);
  const [pestaña, setPestaña] = useState<Pestaña>("proximas");
  const [visibles, setVisibles] = useState(PAGINA);

  function abrirNueva() {
    setEditando(undefined);
    setDialogOpen(true);
  }

  function abrirEditar(v: VisitaFila) {
    setEditando(v);
    setDialogOpen(true);
  }

  function cambiarPestaña(p: Pestaña) {
    setPestaña(p);
    setVisibles(PAGINA);
  }

  const ANIO_ITEMS = Object.fromEntries(anios.map((a) => [String(a), String(a)]));

  // Próximas primero (lo que se consulta todo el tiempo): pendiente,
  // confirmado y reprogramado, ordenadas por fecha más cercana arriba.
  // Realizadas queda aparte para revisar el detalle histórico sin que tape
  // lo que falta hacer — ver pedido de navegabilidad.
  const proximas = useMemo(
    () =>
      visitas
        .filter((v) => v.estado !== "realizado" && v.estado !== "cancelado")
        .sort((a, b) => a.fecha.localeCompare(b.fecha)),
    [visitas],
  );
  const realizadas = useMemo(
    () =>
      visitas
        .filter((v) => v.estado === "realizado")
        .sort((a, b) => b.fecha.localeCompare(a.fecha)),
    [visitas],
  );
  const todas = useMemo(
    () => [...visitas].sort((a, b) => b.fecha.localeCompare(a.fecha)),
    [visitas],
  );

  const proximaVisita = proximas.find((v) => v.fecha > hoy);

  const listaCompleta =
    pestaña === "proximas" ? proximas : pestaña === "realizadas" ? realizadas : todas;
  const lista = listaCompleta.slice(0, visibles);
  const quedanMas = listaCompleta.length > lista.length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Visitas a colegios</h1>
          <p className="text-muted-foreground text-sm">
            Registro de visitas, ferias y contactos con colegios.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={String(anio)}
            onValueChange={(v) => router.push(`/visitas?anio=${v ?? anio}`)}
            items={ANIO_ITEMS}
          >
            {/* Fondo sólido: con el bg-transparent por defecto del trigger y
                el popup translúcido, el selector de año se veía "hueco" al
                lado del botón de Nueva visita. */}
            <SelectTrigger className="bg-card dark:bg-card h-9 w-28 shadow-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-popover">
              {anios.map((a) => (
                <SelectItem key={a} value={String(a)}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" onClick={abrirNueva}>
            <Plus className="size-4" />
            Nueva visita
          </Button>
        </div>
      </div>

      <VisitasDeHoy
        visitas={visitasHoy}
        hoy={hoy}
        proxima={proximaVisita}
        onAbrir={abrirEditar}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
          <div className="bg-muted flex items-center gap-1 rounded-lg p-1">
            {PESTAÑAS.map((p) => {
              const cantidad =
                p.value === "proximas"
                  ? proximas.length
                  : p.value === "realizadas"
                    ? realizadas.length
                    : todas.length;
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => cambiarPestaña(p.value)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    pestaña === p.value
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {p.label}
                  <span className="text-muted-foreground ml-1.5 text-xs">
                    {cantidad}
                  </span>
                </button>
              );
            })}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {listaCompleta.length === 0 ? (
            <p className="text-muted-foreground py-10 text-center text-sm">
              {pestaña === "proximas"
                ? `No hay visitas próximas cargadas para ${anio}.`
                : pestaña === "realizadas"
                  ? `Todavía no se marcó ninguna visita como realizada en ${anio}.`
                  : `Todavía no hay visitas cargadas para ${anio}.`}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b text-xs">
                    <th className="w-24 px-3 py-2 text-center font-medium">Hora</th>
                    <th className="px-3 py-2 text-left font-medium">Colegio</th>
                    <th className="hidden px-3 py-2 text-center font-medium sm:table-cell">Tipo</th>
                    <th className="hidden px-3 py-2 text-center font-medium md:table-cell">Integrantes</th>
                    <th className="hidden px-3 py-2 text-center font-medium md:table-cell">Alumnos</th>
                    <th className="hidden px-3 py-2 text-center font-medium sm:table-cell">Estado</th>
                    <th className="w-10 px-3 py-2 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((v) => (
                    <tr key={v.id} className="hover:bg-muted/40 border-b align-middle last:border-0">
                      {/* Hora grande arriba, día chico abajo: lo primero que
                          se busca es a qué hora es. */}
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {v.hora_inicio ? (
                          <p className="text-lg leading-tight font-bold tabular-nums">
                            {formatHora(v.hora_inicio)}
                          </p>
                        ) : (
                          <p className="text-muted-foreground text-xs leading-tight">Sin hora</p>
                        )}
                        <p className="text-muted-foreground text-xs capitalize tabular-nums">
                          {diaSemana(v.fecha)} {formatFecha(v.fecha)}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium">{v.colegio_nombre}</p>
                        {v.ciudad && (
                          <p className="text-muted-foreground text-xs">{v.ciudad}</p>
                        )}
                        {/* En celular no hay columna de tipo: va acá abajo. */}
                        <div className="mt-1.5 sm:hidden">
                          <TipoVisitaChip tipo={v.tipo} />
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 text-center sm:table-cell">
                        <TipoVisitaChip tipo={v.tipo} />
                      </td>
                      <td className="hidden px-3 py-3 md:table-cell">
                        <div className="flex justify-center">
                          {v.integrantes.length > 0 ? (
                            <UserAvatarStack usuarios={v.integrantes} size="sm" max={4} />
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 text-center tabular-nums md:table-cell">
                        {v.cant_alumnos ?? "—"}
                      </td>
                      <td className="hidden px-3 py-3 sm:table-cell">
                        <div className="text-muted-foreground flex items-center justify-center gap-1.5 text-xs whitespace-nowrap">
                          <span className={cn("size-1.5 shrink-0 rounded-full", ESTADO_PUNTO[v.estado])} />
                          {labelEstadoVisita(v.estado)}
                          {v.google_event_id && (
                            <CalendarCheck
                              className="size-3.5"
                              aria-label="Sincronizada con Google Calendar"
                            />
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {puedeConfirmarse(v, hoy) && (
                          <ConfirmarVisitaButton visitaId={v.id} compacto className="mr-1" />
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-7"
                          aria-label="Editar visita"
                          title="Editar"
                          onClick={() => abrirEditar(v)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {quedanMas && (
                <div className="flex justify-center border-t py-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setVisibles((v) => v + PAGINA)}
                  >
                    Mostrar {Math.min(PAGINA, listaCompleta.length - lista.length)} más
                    ({listaCompleta.length - lista.length} restantes)
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Collapsible defaultOpen={false}>
        <Card>
          <CollapsibleTrigger className="hover:bg-muted/40 flex w-full items-center justify-between rounded-t-xl px-(--card-spacing) py-4 text-left">
            <span className="font-heading text-base font-medium">
              Directorio de colegios ({colegios.length})
            </span>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="p-0">
              <ColegiosCliente colegios={colegios} />
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Al final: lo primero que se busca al entrar son las visitas. */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Presencia del equipo — {anio}</CardTitle>
        </CardHeader>
        <CardContent>
          <PresenciaEquipo presencia={presencia} />
        </CardContent>
      </Card>

      <VisitaDialog
        key={editando?.id ?? "nueva"}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        colegios={colegios}
        usuarios={usuarios}
        visitaInicial={editando}
      />
    </div>
  );
}
