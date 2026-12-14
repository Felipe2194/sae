"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Bot, Check, Copy, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { revocarConexionIa } from "./actions";

export type ConexionIaFila = {
  id: string;
  app: string;
  creada_en: string;
  ultimo_uso_en: string | null;
};

function fecha(iso: string): string {
  return new Date(iso).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ConexionesIaCard({
  conexiones,
  urlMcp,
}: {
  conexiones: ConexionIaFila[];
  urlMcp: string;
}) {
  const [revocando, startRevocar] = useTransition();
  const [copiado, setCopiado] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Bot className="size-4" />
          Conexiones con IA
        </CardTitle>
        <CardDescription>
          Conectá tu asistente (Claude, ChatGPT…) para preguntarle por tus
          tareas, las novedades, la bitácora del equipo, la agenda y las
          visitas. Es de solo lectura, ve lo mismo que vos en SAE y no hace
          falta copiar ninguna clave: al conectarlo te va a pedir que inicies
          sesión acá y toques &quot;Permitir&quot;.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Dirección del conector</p>
          <div className="flex gap-2">
            <code className="bg-muted flex-1 truncate rounded px-2 py-2 text-xs">
              {urlMcp}
            </code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(urlMcp);
                setCopiado(true);
                setTimeout(() => setCopiado(false), 2000);
              }}
            >
              {copiado ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copiado ? "Copiada" : "Copiar"}
            </Button>
          </div>
          <ul className="text-muted-foreground flex flex-col gap-1 text-xs">
            <li>
              <span className="text-foreground font-medium">Claude:</span>{" "}
              Configuración → Conectores → Agregar conector personalizado →
              pegá la dirección → Conectar.
            </li>
            <li>
              <span className="text-foreground font-medium">ChatGPT:</span>{" "}
              en la configuración de conectores, agregá uno personalizado
              (MCP) con esta dirección y autenticación OAuth.
            </li>
          </ul>
        </div>

        {conexiones.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Todavía no conectaste ninguna IA.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {conexiones.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.app}</p>
                  <p className="text-muted-foreground text-xs">
                    Conectada {fecha(c.creada_en)} ·{" "}
                    {c.ultimo_uso_en
                      ? `último uso ${fecha(c.ultimo_uso_en)}`
                      : "sin usar"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={revocando}
                  aria-label={`Desconectar ${c.app}`}
                  onClick={() =>
                    startRevocar(async () => {
                      const r = await revocarConexionIa(c.id);
                      if (r.error) toast.error(r.error);
                      else toast.success(`${c.app} desconectada.`);
                    })
                  }
                >
                  <Unplug className="size-4" />
                  Desconectar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
