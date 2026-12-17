"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  Copy,
  Hand,
  Loader2,
  MapPin,
  Pencil,
  RefreshCw,
  ShieldAlert,
  Square,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { mensajeDeError } from "@/lib/errores";
import {
  DURACIONES_MIN,
  LABEL_MOTIVO,
  formatearCodigo,
  type AsistenciaFila,
  type RechazoFila,
} from "@/lib/becas/asistencia";
import { nombreCompleto } from "@/lib/becas/tipos";
import {
  abrirAsistencia,
  cerrarAsistencia,
  eliminarActividad,
  guardarActividad,
  marcarPresenteManual,
  quitarAsistencia,
} from "../../asistencia-actions";
import { ActividadDialog } from "../../actividad-dialog";
import { Selector } from "../../selector";

type Props = {
  actividad: {
    id: string;
    nombre: string;
    fecha: string;
    lugar: string | null;
    notas: string | null;
    radio_m: number;
    codigo: string | null;
    restante_ms: number | null;
  };
  presentes: AsistenciaFila[];
  rechazos: RechazoFila[];
  estudiantes: { id: string; dni: string; apellido: string; nombre: string }[];
  puedeEditar: boolean;
};

function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

const hora = (ms: number) =>
  // Zona fija: el render del servidor (UTC en Vercel) y el del celular tienen
  // que dar la misma hora.
  new Date(ms).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Argentina/Buenos_Aires",
  });

function leerUbicacion(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("sin-geo"));
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0,
    });
  });
}

export function PanelAsistencia({ actividad, presentes, rechazos, estudiantes, puedeEditar }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [minutos, setMinutos] = useState("5");
  const [abriendo, setAbriendo] = useState(false);
  const [precisionCentro, setPrecisionCentro] = useState<number | null>(null);
  const [editando, setEditando] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  // El servidor manda cuánto falta (restante_ms); acá se descuenta lo que
  // pasó desde que llegó. Cada refresco trae un valor nuevo.
  const abierta = actividad.codigo !== null && actividad.restante_ms !== null;
  const [marca, setMarca] = useState({ base: actividad.restante_ms, transcurrido: 0 });
  if (marca.base !== actividad.restante_ms) {
    // Llegó un valor nuevo del servidor: se vuelve a contar desde ahí.
    setMarca({ base: actividad.restante_ms, transcurrido: 0 });
  }
  const restanteMs = abierta ? Math.max(0, (actividad.restante_ms ?? 0) - marca.transcurrido) : 0;

  useEffect(() => {
    if (!abierta) return;
    const desde = Date.now();
    const tic = setInterval(
      () => setMarca((m) => ({ ...m, transcurrido: Date.now() - desde })),
      1000,
    );
    // Mientras está abierta, la lista de presentes se actualiza sola. Solo
    // durante la ventana (unos minutos): no queda consultando la base.
    const refresco = setInterval(() => router.refresh(), 5000);
    return () => {
      clearInterval(tic);
      clearInterval(refresco);
    };
  }, [abierta, actividad.restante_ms, router]);

  useEffect(() => {
    if (abierta && restanteMs === 0) router.refresh();
  }, [abierta, restanteMs, router]);

  const presentesIds = useMemo(() => new Set(presentes.map((p) => p.estudiante_id)), [presentes]);
  const q = busqueda.trim().toLowerCase();
  const candidatos = q
    ? estudiantes
        .filter(
          (e) =>
            !presentesIds.has(e.id) && (nombreCompleto(e).toLowerCase().includes(q) || e.dni.includes(q)),
        )
        .slice(0, 8)
    : [];

  async function pedirAsistencia() {
    setAbriendo(true);
    try {
      const pos = await leerUbicacion();
      setPrecisionCentro(Math.round(pos.coords.accuracy));
      const r = await abrirAsistencia(
        actividad.id,
        { lat: pos.coords.latitude, lng: pos.coords.longitude, precision: pos.coords.accuracy },
        Number(minutos),
      );
      if ("error" in r) toast.error(r.error);
      else router.refresh();
    } catch (err) {
      if (err && typeof err === "object" && "code" in err) {
        toast.error(
          "No se pudo leer tu ubicación. Activala para este sitio (y el GPS del celular) y probá de nuevo.",
        );
      } else {
        toast.error(mensajeDeError(err, "No se pudo pedir la asistencia."));
      }
    }
    setAbriendo(false);
  }

  function ejecutar(accion: () => Promise<{ ok: true } | { error: string }>, falla: string, ok?: string) {
    startTransition(async () => {
      try {
        const r = await accion();
        if ("error" in r) toast.error(r.error);
        else {
          if (ok) toast.success(ok);
          router.refresh();
        }
      } catch (err) {
        toast.error(mensajeDeError(err, falla));
      }
    });
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Link copiado.");
    } catch {
      toast.error("No se pudo copiar.");
    }
  }

  const mm = Math.floor(restanteMs / 60000);
  const ss = Math.floor((restanteMs % 60000) / 1000);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/becas"
            className="text-muted-foreground hover:text-foreground mb-1 flex items-center gap-1 text-sm"
          >
            <ArrowLeft className="size-4" />
            Becas
          </Link>
          <h1 className="text-2xl font-semibold">{actividad.nombre}</h1>
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm">
            <span>{fechaCorta(actividad.fecha)}</span>
            {actividad.lugar && (
              <span className="flex items-center gap-0.5">
                <MapPin className="size-3.5" />
                {actividad.lugar}
              </span>
            )}
            <span>· radio {actividad.radio_m} m</span>
          </p>
          {actividad.notas && <p className="mt-1 text-sm whitespace-pre-wrap">{actividad.notas}</p>}
        </div>
        {puedeEditar && (
          <div className="flex shrink-0 gap-1">
            <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEditando(true)}>
              <Pencil className="size-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Eliminar"
              onClick={() => {
                if (!window.confirm("¿Eliminar la actividad con todas sus asistencias?")) return;
                startTransition(async () => {
                  try {
                    const r = await eliminarActividad(actividad.id);
                    if ("error" in r) toast.error(r.error);
                    else router.push("/becas");
                  } catch (err) {
                    toast.error(mensajeDeError(err, "No se pudo eliminar."));
                  }
                });
              }}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        )}
      </div>

      {puedeEditar && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-5 text-center">
            {abierta && restanteMs > 0 ? (
              <>
                <p className="text-muted-foreground text-sm">Decí en voz alta:</p>
                <p className="font-mono text-5xl font-bold tracking-wider sm:text-6xl">
                  {formatearCodigo(actividad.codigo!)}
                </p>
                <p className="text-muted-foreground text-sm tabular-nums" suppressHydrationWarning>
                  Vence en {mm}:{String(ss).padStart(2, "0")} · {presentes.length} presentes
                </p>
                <button
                  type="button"
                  onClick={() => copiar(`${window.location.origin}/asistencia`)}
                  className="bg-muted flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm"
                >
                  Copiar link para los estudiantes
                  <Copy className="size-3.5" />
                </button>
                {precisionCentro !== null && precisionCentro > 100 && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    Tu GPS dio un margen de ±{precisionCentro} m. Si a varios les da &ldquo;fuera del
                    lugar&rdquo;, renová el código parado cerca de una ventana.
                  </p>
                )}
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={pedirAsistencia} disabled={abriendo}>
                    {abriendo ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                    Código nuevo
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => ejecutar(() => cerrarAsistencia(actividad.id), "No se pudo cerrar.")}
                  >
                    <Square className="size-4" />
                    Cerrar ya
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="max-w-md text-sm">
                  Pedí la asistencia <span className="font-medium">desde tu celular, en el lugar</span>{" "}
                  y en un momento que no se espere. Tu ubicación pasa a ser el centro del radio.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Selector
                    ariaLabel="Duración"
                    className="w-32"
                    value={minutos}
                    onChange={setMinutos}
                    opciones={DURACIONES_MIN.map((m) => ({ value: String(m), label: `${m} minutos` }))}
                  />
                  <Button onClick={pedirAsistencia} disabled={abriendo}>
                    {abriendo ? <Loader2 className="size-4 animate-spin" /> : <Hand className="size-4" />}
                    {abriendo ? "Leyendo ubicación…" : "Pedir asistencia ahora"}
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col gap-2">
        <h2 className="font-semibold">Presentes ({presentes.length})</h2>

        {puedeEditar && (
          <div className="relative">
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Marcar a mano: buscar por nombre o DNI"
            />
            {candidatos.length > 0 && (
              <Card className="mt-1">
                <CardContent className="p-1">
                  {candidatos.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className="hover:bg-muted flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm"
                      onClick={() => {
                        setBusqueda("");
                        ejecutar(
                          () => marcarPresenteManual(actividad.id, e.id),
                          "No se pudo marcar.",
                          `${nombreCompleto(e)} marcado/a presente.`,
                        );
                      }}
                    >
                      <span>
                        {nombreCompleto(e)} <span className="text-muted-foreground text-xs">{e.dni}</span>
                      </span>
                      <UserCheck className="text-muted-foreground size-4" />
                    </button>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        <Card>
          <CardContent className="p-0">
            {presentes.length === 0 ? (
              <p className="text-muted-foreground px-4 py-8 text-center text-sm">Todavía no hay presentes.</p>
            ) : (
              <ul className="divide-y">
                {presentes.map((p) => (
                  <li key={p.estudiante_id} className="flex items-center gap-3 px-4 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{nombreCompleto(p)}</p>
                      <p className="text-muted-foreground text-xs">
                        {p.dni} · {hora(p.registrada_ms)} ·{" "}
                        {p.modo === "manual"
                          ? `a mano${p.marcada_por_nombre ? ` (${p.marcada_por_nombre})` : ""}`
                          : p.distancia_m !== null
                            ? `a ${p.distancia_m} m`
                            : "con código"}
                      </p>
                    </div>
                    {puedeEditar && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-muted-foreground size-7"
                        aria-label="Quitar"
                        onClick={() => {
                          if (!window.confirm(`¿Quitar la asistencia de ${nombreCompleto(p)}?`)) return;
                          ejecutar(() => quitarAsistencia(actividad.id, p.estudiante_id), "No se pudo quitar.");
                        }}
                      >
                        <X className="size-4" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {rechazos.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="flex items-center gap-1.5 font-semibold">
            <ShieldAlert className="size-4 text-amber-600" />
            Intentos rechazados ({rechazos.length})
          </h2>
          <Card>
            <CardContent className="p-0">
              <ul className="divide-y">
                {rechazos.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{r.estudiante ?? `DNI ${r.dni}`}</p>
                      <p className="text-muted-foreground text-xs">
                        {hora(r.creado_ms)} · {LABEL_MOTIVO[r.motivo]}
                        {r.distancia_m !== null ? ` · a ${r.distancia_m} m` : ""}
                        {r.precision_m !== null ? ` (±${r.precision_m} m)` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}

      {editando && (
        <ActividadDialog
          inicial={{
            nombre: actividad.nombre,
            fecha: actividad.fecha,
            lugar: actividad.lugar ?? "",
            notas: actividad.notas ?? "",
            radio_m: actividad.radio_m,
          }}
          onClose={() => setEditando(false)}
          onGuardar={async (data) => {
            try {
              const r = await guardarActividad(actividad.id, data);
              if ("error" in r) toast.error(r.error);
              else {
                setEditando(false);
                router.refresh();
              }
            } catch (err) {
              toast.error(mensajeDeError(err, "No se pudo guardar."));
            }
          }}
        />
      )}
    </div>
  );
}
