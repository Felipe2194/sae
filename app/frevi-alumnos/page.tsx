import type { Metadata } from "next";
import { FreviIcono } from "@/components/features/frevi-icono";
import { configPublico } from "@/lib/frevi/huella";
import { ChatAlumnos } from "./chat-alumnos";

// Chat público de Frevi para los alumnos (etapa 4). Sin sesión. Está apagado
// salvo FREVI_PUBLICO=1 (lib/frevi/huella.ts): mientras tanto la página dice
// que todavía no está disponible.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Frevi · Consultas de la UTN FRVM",
  description: "Asistente de información de la Secretaría de Asuntos Estudiantiles de la UTN FRVM.",
};

export default function FreviAlumnosPage() {
  const activo = configPublico().activo;
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-1 flex-col gap-4 px-4 py-6">
      <header className="flex items-center gap-3">
        <FreviIcono className="size-12" />
        <div>
          <h1 className="text-xl font-semibold">Frevi</h1>
          <p className="text-muted-foreground text-sm">Consultas sobre la UTN FRVM, de la Secretaría de Asuntos Estudiantiles</p>
        </div>
      </header>
      {activo ? (
        <ChatAlumnos />
      ) : (
        <p className="text-muted-foreground rounded-lg border p-4 text-sm">
          Frevi todavía no está disponible. Mientras tanto, escribile a la SAE.
        </p>
      )}
    </main>
  );
}
