"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Copy, KeyRound, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { crearTokenApi, revocarTokenApi } from "./actions";

export type TokenApiFila = {
  id: string;
  nombre: string;
  prefijo: string;
  creado_en: string;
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

function BotonCopiar({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(texto);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 2000);
      }}
    >
      {copiado ? <Check className="size-4" /> : <Copy className="size-4" />}
      {copiado ? "Copiado" : etiqueta}
    </Button>
  );
}

export function TokensApiCard({
  tokens,
  urlBase,
}: {
  tokens: TokenApiFila[];
  urlBase: string;
}) {
  const [estado, accion, pendiente] = useActionState(crearTokenApi, null);
  const [revocando, startRevocar] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  // El token recién creado se muestra hasta que la persona lo oculta: no
  // hay forma de volver a verlo (en la base queda solo el hash).
  const [tokenOcultado, setTokenOcultado] = useState<string | null>(null);
  const tokenVisible =
    estado?.token && estado.token !== tokenOcultado ? estado.token : null;

  useEffect(() => {
    if (estado?.token) formRef.current?.reset();
  }, [estado]);

  const ejemplo = `curl -H "Authorization: Bearer ${tokenVisible ?? "sae_..."}" ${urlBase}/api/v1/resumen`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="size-4" />
          Acceso por API (agentes)
        </CardTitle>
        <CardDescription>
          Generá un token para que tu asistente (ChatGPT, Claude, n8n…) pueda
          consultar tus tareas, las novedades, la bitácora del equipo, la agenda y las visitas de hoy y
          mañana. Es de solo lectura y ve lo mismo que vos en la app. No lo
          compartas: quien lo tenga puede leer esa información.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {tokenVisible && (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3">
            <p className="text-sm font-medium">
              Copiá el token ahora: no se va a volver a mostrar.
            </p>
            <code className="bg-background rounded px-2 py-1.5 text-xs break-all">
              {tokenVisible}
            </code>
            <div className="flex flex-wrap gap-2">
              <BotonCopiar texto={tokenVisible} etiqueta="Copiar token" />
              <BotonCopiar texto={ejemplo} etiqueta="Copiar ejemplo curl" />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setTokenOcultado(tokenVisible)}
              >
                Ya lo guardé
              </Button>
            </div>
          </div>
        )}

        <form ref={formRef} action={accion} className="flex flex-col gap-2">
          <Label htmlFor="token_nombre">Nuevo token</Label>
          <div className="flex gap-2">
            <Input
              id="token_nombre"
              name="nombre"
              placeholder='Para qué es (ej. "ChatGPT")'
              maxLength={60}
              required
            />
            <Button type="submit" disabled={pendiente}>
              {pendiente ? "Generando…" : "Generar"}
            </Button>
          </div>
          {estado?.error && (
            <p role="alert" className="text-destructive text-sm">
              {estado.error}
            </p>
          )}
        </form>

        {tokens.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {tokens.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{t.nombre}</p>
                  <p className="text-muted-foreground text-xs">
                    <code>{t.prefijo}…</code> · creado {fecha(t.creado_en)} ·{" "}
                    {t.ultimo_uso_en
                      ? `último uso ${fecha(t.ultimo_uso_en)}`
                      : "sin usar"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={revocando}
                  aria-label={`Revocar ${t.nombre}`}
                  onClick={() =>
                    startRevocar(async () => {
                      const r = await revocarTokenApi(t.id);
                      if (r.error) toast.error(r.error);
                      else toast.success(`Token "${t.nombre}" revocado.`);
                    })
                  }
                >
                  <Trash2 className="size-4" />
                  Revocar
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="text-muted-foreground flex flex-col gap-1 text-xs">
          <p>
            Endpoints (GET, con el header{" "}
            <code>Authorization: Bearer &lt;token&gt;</code>):{" "}
            <code>/api/v1/resumen</code>, <code>/novedades</code>,{" "}
            <code>/tareas</code>, <code>/bitacora</code>, <code>/calendario?dia=hoy|manana</code>,{" "}
            <code>/visitas?dia=hoy|manana</code>. Límite: 120 pedidos por hora
            por token.
          </p>
          <p>
            Para conectarlo a un GPT o a otro agente, importá la especificación
            desde <code>{urlBase}/api/v1/openapi.json</code>.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
