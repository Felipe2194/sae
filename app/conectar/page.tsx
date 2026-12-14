import type { ReactNode } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CheckCircle2, ShieldCheck, TriangleAlert } from "lucide-react";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { origenDeHeaders, validarPedido } from "@/lib/mcp/oauth";
import { BotonesConexion } from "./botones";

// Pantalla de consentimiento del conector MCP: una IA (Claude, ChatGPT)
// pidió leer los datos de SAE de esta persona. Llega desde /oauth/autorizar.

function Contenedor({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="bg-card flex w-full max-w-md flex-col gap-6 rounded-2xl border p-6 shadow-sm">
        {children}
      </div>
    </div>
  );
}

function Aviso({ texto }: { texto: string }) {
  return (
    <Contenedor>
      <div className="flex items-start gap-3">
        <TriangleAlert className="text-destructive mt-0.5 size-5 shrink-0" />
        <div className="flex flex-col gap-1">
          <h1 className="font-semibold">No se pudo conectar</h1>
          <p className="text-muted-foreground text-sm">{texto}</p>
        </div>
      </div>
      <Link href="/hoy" className="text-primary text-sm underline-offset-4 hover:underline">
        Ir a SAE
      </Link>
    </Contenedor>
  );
}

export default async function ConectarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  if (typeof sp.error === "string") return <Aviso texto={sp.error} />;

  const session = await auth();
  if (!session?.user) redirect("/login");

  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") params.set(k, v);

  const r = await validarPedido(params, origenDeHeaders(await headers()));
  if (!r.ok) {
    if ("redirigir" in r) redirect(r.redirigir);
    return <Aviso texto={r.mostrar} />;
  }

  const [usuario] = await sql<{ nombre: string; email: string; es_cuenta_generica: boolean }[]>`
    select nombre, email, es_cuenta_generica from usuario where id = ${session.user.id}
  `;
  if (!usuario) redirect("/login");
  if (usuario.es_cuenta_generica) {
    return (
      <Aviso texto="Entraste con la cuenta de oficina, que comparte todo el equipo. Cambiá a tu perfil personal desde SAE y volvé a conectar desde tu IA." />
    );
  }

  const destino = new URL(r.pedido.redirectUri).host;

  return (
    <Contenedor>
      <div className="flex flex-col items-center gap-2 text-center">
        <ShieldCheck className="text-primary size-10" />
        <h1 className="text-xl font-semibold tracking-tight">
          {r.pedido.clienteNombre} quiere conectarse a SAE
        </h1>
        <p className="text-muted-foreground text-sm">
          Como <span className="text-foreground font-medium">{usuario.nombre}</span> ({usuario.email})
        </p>
      </div>

      <div className="flex flex-col gap-2 text-sm">
        <p className="font-medium">Va a poder leer, sin modificar nada:</p>
        <ul className="flex flex-col gap-1.5">
          {[
            "Tus tareas",
            "Las novedades de los proyectos",
            "La bitácora del equipo",
            "Las visitas a colegios de hoy y mañana",
            "La agenda del calendario de hoy y mañana",
          ].map((t) => (
            <li key={t} className="flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0 text-green-600" />
              {t}
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground mt-2 text-xs">
          Vas a volver a <span className="text-foreground font-medium">{destino}</span>. Si no
          reconocés esa dirección, cancelá. Podés desconectarla cuando quieras desde tu perfil
          en SAE.
        </p>
      </div>

      <BotonesConexion query={params.toString()} />
    </Contenedor>
  );
}
