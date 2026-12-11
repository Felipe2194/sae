"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, RotateCcw, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/features/selector";
import { useConfirmar } from "@/components/features/confirmar-dialog";
import { cn } from "@/lib/utils";
import { cancelarPendientes, obtenerEnvio, reintentarEnvio } from "./actions";
import { ESTADO_ENVIO, fechaCorta, type EnvioDetalle, type EnvioFila, type EstadoEnvio, type Tanda } from "./tipos";

const TODOS = "_";
const MOTIVO: Record<EnvioFila["motivo"], string> = {
  tanda: "Tanda",
  automatico: "Automático",
  prueba: "Prueba",
  individual: "Individual",
};

const fecha = (s: string | null) => fechaCorta(s);

function ChipEstado({ estado }: { estado: EstadoEnvio }) {
  const e = ESTADO_ENVIO[estado];
  return <Badge className={cn("border font-medium", e.clase)}>{e.label}</Badge>;
}

export function RegistroTab({
  tandas,
  envios,
  filtros,
  puedeEditar,
}: {
  tandas: Tanda[];
  envios: EnvioFila[];
  filtros: { estado: EstadoEnvio | null; tanda: string | null; q: string };
  puedeEditar: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState(filtros.q);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [confirmar, dialogoConfirmar] = useConfirmar();

  function irA(cambios: Partial<{ estado: string | null; tanda: string | null; q: string | null }>) {
    const p = new URLSearchParams();
    const final = { ...filtros, ...cambios };
    if (final.estado) p.set("estado", final.estado);
    if (final.tanda) p.set("tanda", final.tanda);
    if (final.q) p.set("q", final.q);
    router.push(p.size ? `${pathname}?${p}` : pathname);
  }

  async function cancelar(t: Tanda) {
    const ok = await confirmar({
      titulo: `¿Cancelar los ${t.pendientes} mails que quedan en cola?`,
      descripcion: "Los que ya salieron no se tocan. Los cancelados quedan en el registro y se pueden reintentar uno por uno.",
      confirmar: "Cancelar envío",
      destructivo: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const r = await cancelarPendientes(t.id);
      if ("error" in r) toast.error(r.error);
      else toast.success(`${r.cancelados} mails cancelados.`);
    });
  }

  const tandaFiltrada = tandas.find((t) => t.id === filtros.tanda);

  return (
    <div className="flex flex-col gap-5">
      {tandas.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">Tandas</h2>
          <div className="grid gap-2 md:grid-cols-2">
            {tandas.map((t) => {
              const hechos = t.enviados + t.fallidos + t.cancelados;
              const pct = t.total ? Math.round((hechos / t.total) * 100) : 100;
              return (
                <Card key={t.id} className={cn(filtros.tanda === t.id && "ring-primary ring-2")}>
                  <CardContent className="flex flex-col gap-2 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        className="text-left text-sm font-medium hover:underline"
                        onClick={() => irA({ tanda: t.id })}
                      >
                        {t.descripcion}
                      </button>
                      <span className="text-muted-foreground shrink-0 text-xs">{fecha(t.creada_en)}</span>
                    </div>
                    <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                      <div className="bg-primary h-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span>{t.enviados}/{t.total} enviados</span>
                      {t.pendientes > 0 && <span>{t.pendientes} en cola</span>}
                      {t.fallidos > 0 && <span className="text-red-700">{t.fallidos} fallaron</span>}
                      {t.cancelados > 0 && <span>{t.cancelados} cancelados</span>}
                      {t.creada_por && <span>· {t.creada_por}</span>}
                      {puedeEditar && t.pendientes > 0 && (
                        <Button
                          size="xs"
                          variant="ghost"
                          className="ml-auto"
                          onClick={() => cancelar(t)}
                          disabled={isPending}
                        >
                          <Ban className="size-3" />
                          Cancelar lo que falta
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-2 text-sm font-semibold">Mails</h2>
          <Selector
            className="w-40"
            value={filtros.estado ?? TODOS}
            onChange={(v) => irA({ estado: v === TODOS ? null : v })}
            opciones={[
              { value: TODOS, label: "Todos los estados" },
              ...(Object.keys(ESTADO_ENVIO) as EstadoEnvio[]).map((e) => ({ value: e, label: ESTADO_ENVIO[e].label })),
            ]}
            ariaLabel="Estado"
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              irA({ q: q.trim() || null });
            }}
          >
            <Input
              className="h-9 w-64"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por mail, asunto, apellido o DNI"
            />
          </form>
          {tandaFiltrada && (
            <Badge variant="secondary" className="gap-1">
              Tanda: {tandaFiltrada.descripcion}
              <button type="button" aria-label="Quitar filtro de tanda" onClick={() => irA({ tanda: null })}>
                <X className="size-3" />
              </button>
            </Badge>
          )}
        </div>

        <Card>
          <CardContent className="overflow-x-auto p-0">
            {envios.length === 0 ? (
              <p className="text-muted-foreground p-4 text-sm">No hay mails para mostrar.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b text-left">
                    <th className="px-3 py-2 font-medium">Estado</th>
                    <th className="px-3 py-2 font-medium">Para</th>
                    <th className="px-3 py-2 font-medium">Asunto</th>
                    <th className="px-3 py-2 font-medium">Origen</th>
                    <th className="px-3 py-2 font-medium">Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {envios.map((e) => (
                    <tr
                      key={e.id}
                      className="hover:bg-muted/50 cursor-pointer border-b last:border-0"
                      onClick={() => setAbierto(e.id)}
                    >
                      <td className="px-3 py-2">
                        <ChipEstado estado={e.estado} />
                      </td>
                      <td className="px-3 py-2">
                        <div>{e.alumno ?? e.destinatario}</div>
                        {e.alumno && <div className="text-muted-foreground text-xs">{e.destinatario}</div>}
                      </td>
                      <td className="max-w-xs truncate px-3 py-2">{e.asunto}</td>
                      <td className="text-muted-foreground px-3 py-2 text-xs">
                        {MOTIVO[e.motivo]}
                        {e.plantilla && ` · ${e.plantilla}`}
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap">
                        {fecha(e.enviado_en ?? e.creado_en)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
        {envios.length >= 300 && (
          <p className="text-muted-foreground text-xs">Se muestran los últimos 300. Usá los filtros para encontrar otros.</p>
        )}
      </section>

      {abierto && <EnvioDialog id={abierto} puedeEditar={puedeEditar} onClose={() => setAbierto(null)} />}
      {dialogoConfirmar}
    </div>
  );
}

// Lo que recibió exactamente el alumno, más los datos del envío.
export function EnvioDialog({
  id,
  puedeEditar,
  onClose,
}: {
  id: string;
  puedeEditar: boolean;
  onClose: () => void;
}) {
  const [envio, setEnvio] = useState<EnvioDetalle | null | undefined>(undefined);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let vigente = true;
    obtenerEnvio(id).then((e) => vigente && setEnvio(e));
    return () => {
      vigente = false;
    };
  }, [id]);

  function reintentar() {
    startTransition(async () => {
      const r = await reintentarEnvio(id);
      if ("error" in r) toast.error(r.error);
      else {
        toast.success("Vuelve a la cola.");
        onClose();
      }
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{envio ? envio.asunto : "Mail"}</DialogTitle>
          <DialogDescription>{envio ? `Para ${envio.destinatario}` : "Cargando…"}</DialogDescription>
        </DialogHeader>
        {envio === null && <p className="text-sm">No se encontró este mail.</p>}
        {envio && (
          <div className="flex flex-col gap-3">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Estado</dt>
              <dd>
                <ChipEstado estado={envio.estado} />
              </dd>
              <dt className="text-muted-foreground">Creado</dt>
              <dd>
                {fecha(envio.creado_en)}
                {envio.disparado_por && ` por ${envio.disparado_por}`}
              </dd>
              <dt className="text-muted-foreground">Enviado</dt>
              <dd>{fecha(envio.enviado_en)}</dd>
              {envio.plantilla && (
                <>
                  <dt className="text-muted-foreground">Plantilla</dt>
                  <dd>
                    {envio.plantilla}
                    {envio.plantilla_version && ` (versión ${envio.plantilla_version})`}
                  </dd>
                </>
              )}
              <dt className="text-muted-foreground">Intentos</dt>
              <dd>{envio.intentos}</dd>
              {envio.mensaje_id && (
                <>
                  <dt className="text-muted-foreground">Id</dt>
                  <dd className="font-mono text-xs break-all">{envio.mensaje_id}</dd>
                </>
              )}
              {envio.ultimo_error && (
                <>
                  <dt className="text-muted-foreground">Error</dt>
                  <dd className="text-xs break-words text-red-700">{envio.ultimo_error}</dd>
                </>
              )}
            </dl>
            <div
              className="max-h-[420px] overflow-y-auto rounded-lg border bg-white p-4"
              // Es el HTML guardado al encolar, armado con textoAHtml (escapado).
              dangerouslySetInnerHTML={{ __html: envio.cuerpo_html }}
            />
            {puedeEditar && (envio.estado === "fallido" || envio.estado === "cancelado") && (
              <Button onClick={reintentar} disabled={isPending} className="self-end">
                <RotateCcw className="size-4" />
                Reintentar
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
