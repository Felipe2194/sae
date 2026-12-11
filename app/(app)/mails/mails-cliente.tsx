"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FlaskConical, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { cargarPlantillasSugeridas, procesarAhora } from "./actions";
import { PlantillasTab } from "./plantillas-tab";
import { EnviarTab, type EdicionParaFiltro } from "./enviar-tab";
import { RegistroTab } from "./registro-tab";
import { AutomaticosTab } from "./automaticos-tab";
import type { Disparador, EnvioFila, EstadoEnvio, Plantilla, Tanda } from "./tipos";

export type DatosMails = {
  puedeEditar: boolean;
  plantillas: Plantilla[];
  tandas: Tanda[];
  envios: EnvioFila[];
  disparadores: Disparador[];
  carreras: string[];
  programas: { id: string; nombre: string }[];
  anios: number[];
  seminarios: EdicionParaFiltro[];
  filtros: { estado: EstadoEnvio | null; tanda: string | null; q: string };
  proveedor: "prueba" | "graph" | "smtp";
  desvio: boolean;
  remitente: string | null;
  miEmail: string;
};

type Pestaña = "plantillas" | "enviar" | "registro" | "automaticos";

export function MailsCliente(datos: DatosMails) {
  const { puedeEditar, plantillas, tandas, envios, proveedor } = datos;
  const router = useRouter();
  const filtrando = !!(datos.filtros.estado || datos.filtros.tanda || datos.filtros.q);
  const [pestaña, setPestaña] = useState<Pestaña>(
    filtrando ? "registro" : plantillas.length === 0 ? "plantillas" : "enviar",
  );
  const [isPending, startTransition] = useTransition();

  // Mientras haya mails en cola, empujar la cola cada 20 s y refrescar:
  // así una tanda avanza con la pantalla abierta aunque no haya cron.
  const hayPendientes =
    tandas.some((t) => t.pendientes > 0) || envios.some((e) => e.estado === "pendiente" || e.estado === "enviando");
  const corriendo = useRef(false);
  useEffect(() => {
    if (!hayPendientes) return;
    const id = setInterval(async () => {
      if (corriendo.current) return;
      corriendo.current = true;
      try {
        await procesarAhora();
        router.refresh();
      } finally {
        corriendo.current = false;
      }
    }, 20_000);
    return () => clearInterval(id);
  }, [hayPendientes, router]);

  function cargarSugeridas() {
    startTransition(async () => {
      const r = await cargarPlantillasSugeridas();
      if ("error" in r) toast.error(r.error);
      else if (r.cargadas === 0) toast.info("Las plantillas sugeridas ya estaban cargadas.");
      else toast.success(`Se cargaron ${r.cargadas} plantillas. Revisalas antes de usarlas.`);
    });
  }

  const pestañas: { value: Pestaña; label: string; aviso?: number }[] = [
    { value: "plantillas", label: "Plantillas" },
    { value: "enviar", label: "Enviar" },
    {
      value: "registro",
      label: "Registro",
      aviso: tandas.reduce((n, t) => n + t.fallidos, 0) || undefined,
    },
    { value: "automaticos", label: "Automáticos" },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Mails</h1>
          <p className="text-muted-foreground text-sm">
            Plantillas y envíos a alumnos, uno por alumno, con registro de cada mail.
          </p>
        </div>
        <EstadoProveedor proveedor={proveedor} desvio={datos.desvio} remitente={datos.remitente} />
      </div>

      {plantillas.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <Mail className="text-muted-foreground size-8" />
            <p className="font-medium">Todavía no hay plantillas</p>
            <p className="text-muted-foreground max-w-md text-sm">
              Una plantilla es un mail armado una sola vez, con variables ({"{{nombre}}"},{" "}
              {"{{legajo}}"}…) y partes que cambian según la situación de cada alumno.
            </p>
            {puedeEditar && (
              <Button onClick={cargarSugeridas} disabled={isPending}>
                {isPending ? "Cargando…" : "Cargar plantillas sugeridas"}
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <div className="bg-muted flex w-full items-center gap-1 overflow-x-auto rounded-lg p-1 sm:w-fit">
        {pestañas.map((p) => (
          <button
            key={p.value}
            type="button"
            onClick={() => setPestaña(p.value)}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              pestaña === p.value
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {p.label}
            {!!p.aviso && (
              <span className="rounded-full bg-red-600 px-1.5 text-[11px] leading-5 font-semibold text-white">
                {p.aviso}
              </span>
            )}
          </button>
        ))}
      </div>

      {pestaña === "plantillas" && (
        <PlantillasTab
          plantillas={plantillas}
          puedeEditar={puedeEditar}
          miEmail={datos.miEmail}
          onCargarSugeridas={cargarSugeridas}
          cargando={isPending}
        />
      )}
      {pestaña === "enviar" && (
        <EnviarTab
          plantillas={plantillas.filter((p) => p.activa)}
          puedeEditar={puedeEditar}
          carreras={datos.carreras}
          programas={datos.programas}
          anios={datos.anios}
          seminarios={datos.seminarios}
          proveedor={proveedor}
          onEnviado={() => setPestaña("registro")}
        />
      )}
      {pestaña === "registro" && (
        <RegistroTab tandas={tandas} envios={envios} filtros={datos.filtros} puedeEditar={puedeEditar} />
      )}
      {pestaña === "automaticos" && (
        <AutomaticosTab
          plantillas={plantillas.filter((p) => p.activa)}
          disparadores={datos.disparadores}
          puedeEditar={puedeEditar}
        />
      )}
    </div>
  );
}

function EstadoProveedor({
  proveedor,
  desvio,
  remitente,
}: {
  proveedor: DatosMails["proveedor"];
  desvio: boolean;
  remitente: string | null;
}) {
  if (proveedor === "prueba") {
    return (
      <div className="flex max-w-sm items-start gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900 dark:border-violet-900 dark:bg-violet-950 dark:text-violet-200">
        <FlaskConical className="mt-0.5 size-4 shrink-0" />
        <span>
          <strong>Modo prueba:</strong> no sale ningún mail. Todo queda registrado como
          &ldquo;simulado&rdquo; para revisar cómo se vería.
        </span>
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex max-w-sm items-start gap-2 rounded-lg border px-3 py-2 text-sm",
        desvio
          ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
          : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
      )}
    >
      <ShieldCheck className="mt-0.5 size-4 shrink-0" />
      <span>
        Envía desde <strong>{remitente ?? "la casilla institucional"}</strong> (
        {proveedor === "graph" ? "Microsoft 365" : "SMTP"}).
        {desvio && " Desvío activo: todos los mails van a la casilla de prueba."}
      </span>
    </div>
  );
}
