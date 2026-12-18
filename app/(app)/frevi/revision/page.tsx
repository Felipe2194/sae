import Link from "next/link";
import { withUser } from "@/lib/db";
import { ErrorAccesoFrevi, sesionFrevi } from "@/lib/frevi/integracion";
import { conOrganizacion } from "@/lib/frevi/db-frevi";
import { puede } from "@/lib/frevi/roles";
import { bandeja, faqsPorAprobar, resumen } from "@/lib/frevi/revision";
import { bloqueosActivos } from "@/lib/frevi/uso";
import { FreviIcono } from "@/components/features/frevi-icono";
import { senalesAbiertas } from "@/lib/frevi/senales-db";
import { rankingSemanal, variantesPorAprobar } from "@/lib/frevi/ranking-db";
import { RankingCliente } from "./ranking-cliente";
import { PruebasCliente } from "./pruebas-cliente";
import { vistaPruebas } from "@/lib/frevi/corridas";
import { RevisionCliente } from "./revision-cliente";
import { SenalesCliente } from "./senales-cliente";
import { GuardadasCliente } from "./guardadas-cliente";
import { configGuardadas, guardadasVigentes } from "@/lib/frevi/guardadas";
import { Pestanas, vistaDesde, type Vista } from "./pestanas";

// Bandeja de revisión de Frevi: lo que el equipo marcó como mal, las
// preguntas frecuentes por aprobar, el botón de publicar y los números de la
// semana. La ven editores, aprobadores y admins de Frevi (lib/frevi/roles.ts).
//
// Pestañas (?vista=): Marcas (lo que marcó el equipo), Señales (lo que Frevi no
// supo contestar o que los estudiantes tuvieron que volver a preguntar) y
// Ranking de la semana (las preguntas más hechas, agrupadas, con sus variantes) y
// Pruebas (el set de pruebas corrido sobre lo aprobado, antes de publicar) y
// Guardadas (respuestas que se sirven sin modelo a quien pregunta lo mismo).
export default async function RevisionFreviPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const vista: Vista = vistaDesde((await searchParams).vista);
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
    items: vista === "marcas" ? await bandeja(db) : [],
    senales: vista === "senales" ? await senalesAbiertas(db) : [],
    ranking: vista === "semana" ? await rankingSemanal(db, 7) : [],
    pruebas: vista === "pruebas" ? await vistaPruebas(db) : null,
    guardadas: vista === "guardadas" ? await guardadasVigentes(db) : [],
    variantes: vista === "marcas" && puede(sesion.rol, "aprobar") ? await variantesPorAprobar(db) : [],
    numeros: await resumen(db, 7),
    faqs: vista === "marcas" && puede(sesion.rol, "aprobar") ? await faqsPorAprobar(db) : [],
    bloqueos: vista === "marcas" && puede(sesion.rol, "desbloquear") ? await bloqueosActivos(db) : [],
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
      <Pestanas
        actual={vista}
        cuentas={{ marcas: datos.numeros.pendientes, senales: datos.numeros.senalesAbiertas }}
      />
      {vista === "marcas" && (
        <RevisionCliente
          items={datos.items}
          numeros={datos.numeros}
          faqs={datos.faqs}
          variantes={datos.variantes}
          bloqueos={datos.bloqueos}
          nombres={nombres}
          puedeAprobar={puede(sesion.rol, "aprobar")}
          puedeDesbloquear={puede(sesion.rol, "desbloquear")}
        />
      )}
      {vista === "senales" && <SenalesCliente grupos={datos.senales} sinDato7d={datos.numeros.sinDato} />}
      {vista === "semana" && <RankingCliente grupos={datos.ranking} />}
      {vista === "pruebas" && datos.pruebas && (
        <PruebasCliente vista={datos.pruebas} puedeCorrer={puede(sesion.rol, "publicar")} />
      )}
      {vista === "guardadas" && (
        <GuardadasCliente
          guardadas={datos.guardadas}
          activa={configGuardadas().activa}
          puedeAprobar={puede(sesion.rol, "aprobar")}
        />
      )}
    </div>
  );
}
