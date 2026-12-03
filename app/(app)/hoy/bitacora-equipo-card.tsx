"use client";

import { useState } from "react";
import { Users2, ChevronDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

type Entrada = {
  nombre: string;
  avatar_color: string | null;
  hecho: string | null;
  pendiente: string | null;
  observaciones: string | null;
  hora: string;
  // Se guardó sola al cierre del turno con lo precargado (ver
  // 057_bitacora_cierre_por_turno.sql), no la cargó la persona.
  guardada_automaticamente: boolean;
  // "Hoy", "Ayer" o "Viernes 28/11": también se muestra el último día
  // anterior, para que el turno mañana lea lo que dejó la tarde.
  dia: string;
};

type Props = { entradas: Entrada[] };

function iniciales(nombre: string): string {
  const p = nombre.trim().split(/\s+/);
  if (p.length === 1) return p[0].slice(0, 2).toUpperCase();
  return (p[0][0] + p[p.length - 1][0]).toUpperCase();
}

// Lo que cargó el resto del equipo hoy y el último día anterior — para que
// el turno siguiente vea acá qué se hizo y qué quedó pendiente, en vez de
// tener que leerlo en el grupo de WhatsApp. Vive en la columna principal de
// /hoy (debajo de "En la oficina"), con letra más grande que el resto de los
// widgets: es texto para leer, no un vistazo. Colapsable y arranca abierta.
export function BitacoraEquipoCard({ entradas }: Props) {
  const [abierta, setAbierta] = useState(true);

  if (entradas.length === 0) return null;

  return (
    <Collapsible open={abierta} onOpenChange={setAbierta}>
      <Card>
        <CollapsibleTrigger
          nativeButton={false}
          render={<CardHeader className="cursor-pointer select-none pb-2 pt-4 px-4" />}
        >
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Users2 className="size-4 text-muted-foreground shrink-0" />
            Bitácora del equipo
            <span className="ml-auto flex items-center gap-1.5 shrink-0">
              <Badge variant="outline">{entradas.length}</Badge>
              <ChevronDown
                className={`size-4 text-muted-foreground transition-transform ${abierta ? "rotate-180" : ""}`}
              />
            </span>
          </CardTitle>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="px-4 pb-4 pt-1">
            {/* Tope de alto generoso con scroll interno: con muchas entradas
                no se come toda la página, pero se leen varias sin scrollear. */}
            <div className="flex max-h-[520px] flex-col gap-4 overflow-y-auto pr-1">
              {entradas.map((e, i) => (
                <div key={i} className="flex gap-3 border-t pt-4 first:border-t-0 first:pt-0">
                  <Avatar className="size-9 shrink-0">
                    <AvatarFallback
                      className="text-xs font-semibold text-white"
                      style={{ backgroundColor: e.avatar_color ?? "#94a3b8" }}
                    >
                      {iniciales(e.nombre)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                    <p className="text-[15px] font-semibold">
                      {e.nombre}
                      <span className="text-muted-foreground font-normal">
                        {" · "}
                        {e.dia !== "Hoy" && `${e.dia} · `}
                        {e.guardada_automaticamente ? "guardada sola al cierre" : e.hora}
                      </span>
                    </p>
                    {e.hecho && (
                      <p className="text-[15px] leading-relaxed whitespace-pre-line">
                        <span className="font-semibold">Hizo: </span>
                        {e.hecho}
                      </p>
                    )}
                    {e.pendiente && (
                      <p className="text-[15px] leading-relaxed whitespace-pre-line">
                        <span className="font-semibold text-amber-700 dark:text-amber-400">
                          Quedó pendiente:{" "}
                        </span>
                        {e.pendiente}
                      </p>
                    )}
                    {e.observaciones && (
                      <p className="text-[15px] leading-relaxed whitespace-pre-line">
                        <span className="font-semibold">Observaciones: </span>
                        {e.observaciones}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
