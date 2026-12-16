import Link from "next/link";
import { withUser } from "@/lib/db";
import { ErrorAccesoFrevi, sesionFrevi } from "@/lib/frevi/integracion";
import { conOrganizacion } from "@/lib/frevi/db-frevi";
import { puede } from "@/lib/frevi/roles";
import { bandeja, faqsPorAprobar, resumen } from "@/lib/frevi/revision";
import { bloqueosActivos } from "@/lib/frevi/uso";
import { FreviIcono } from "@/components/features/frevi-icono";
import { RevisionCliente } from "./revision-cliente";

// Bandeja de revisión de Frevi: lo que el equipo marcó como mal, las
// preguntas frecuentes por aprobar, el botón de publicar y los números de la
// semana. La ven editores, aprobadores y admins de Frevi (lib/frevi/roles.ts).
export default async function RevisionFreviPage() {
  let sesion;
  try {
    sesion = await sesionFrevi();
  } catch (e) {
    if (e instanceof ErrorAccesoFrevi) {
      return <p className="text-muted-foreground mx-auto max-w-3xl rounded-lg border p-4 text-sm">{e.message}</p>;
    }
    throw e;
  }
  if (!puede(sesion.rol, "revisar")) {
    return (
      <p className="text-muted-foreground mx-auto max-w-3xl rounded-lg border p-4 text-sm">
        La bandeja de revisión es para editores, aprobadores y admins de Frevi. Desde el{" "}
        <Link href="/frevi" className="underline">
          chat
        </Link>{" "}
        podés marcar respuestas igual.
      </p>
    );
  }

  const datos = await conOrganizacion(sesion.organizacionId, async (db) => ({
    items: await bandeja(db),
    numeros: await resumen(db, 7),
    faqs: puede(sesion.rol, "aprobar") ? await faqsPorAprobar(db) : [],
    bloqueos: puede(sesion.rol, "desbloquear") ? await bloqueosActivos(db) : [],
  }));

  // Los nombres están en la base de SAE: se buscan solo para quienes aparecen en pantalla.
  const ids = [
    ...new Set(
      [...datos.items.map((i) => i.usuarioId), ...datos.bloqueos.map((b) => b.usuarioId)].filter(
        (x): x is string => Boolean(x),
      ),
    ),
  ];
  const nombres: Record<string, string> = ids.length
    ? Object.fromEntries(
        (
          await withUser(sesion.usuarioId, (tx) =>
            tx<{ id: string; nombre: string }[]>`select id, nombre from usuario where id in ${tx(ids)}`,
          )
        ).map((u) => [u.id, u.nombre]),
      )
    : {};

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
          <FreviIcono className="size-10" />
          Frevi · Revisión
        </h1>
        <p className="text-muted-foreground text-sm">
          Lo que el equipo marcó como mal en el{" "}
          <Link href="/frevi" className="underline">
            chat de prueba
          </Link>
          . Cada marca se convierte en una pregunta frecuente (que corrige la respuesta) y, si conviene,
          en una prueba (para que no vuelva a fallar). Lo aprobado llega al chat cuando se publica.
        </p>
      </div>
      <RevisionCliente
        items={datos.items}
        numeros={datos.numeros}
        faqs={datos.faqs}
        bloqueos={datos.bloqueos}
        nombres={nombres}
        puedeAprobar={puede(sesion.rol, "aprobar")}
        puedeDesbloquear={puede(sesion.rol, "desbloquear")}
      />
    </div>
  );
}
