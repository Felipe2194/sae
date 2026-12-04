import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { withUser } from "@/lib/db";
import { redirectSeccionDeshabilitada, redirectSesionInvalida, redirectSinPermiso } from "@/lib/redirects";
import { labelTipoVisita, labelEstadoVisita } from "@/app/(app)/visitas/tipos";
import type { EstadoVisita, TipoVisita } from "@/types/database";
import { ImprimirBoton } from "./imprimir-boton";
import {
  DEPTO_SEDE,
  LOCALIDADES_DEPTO_SEDE,
  MapaAlcance,
  normalizar,
  ubicarLocalidad,
  type LocalidadUbicada,
} from "@/lib/visitas/mapa-alcance";

type DetalleVisita = {
  id: string;
  fecha: string;
  colegio_nombre: string;
  ciudad: string | null;
  zona: string | null;
  tipo: TipoVisita;
  estado: EstadoVisita;
  cant_alumnos: number | null;
  contacto_nombre: string | null;
  integrantes: string[];
};

// Una fila por localidad y provincia tal como están cargadas en el colegio.
type LocalidadFila = {
  ciudad: string;
  provincia: string | null;
  viajes: number;
  nos_visitaron: number;
  alumnos: number;
  colegios: number;
};

type InstitucionFila = {
  nombre: string;
  ciudad: string | null;
  viajes: number;
  nos_visitaron: number;
  alumnos: number;
};

// Localidades del colegio agrupadas por la localidad real del mapa ("Tio
// Pujio" y "Tío Pujio" son la misma). Las que no se encuentran en los datos
// de la región quedan aparte.
type LocalidadResumen = LocalidadFila & { ubicada: LocalidadUbicada | null };

function agruparLocalidades(filas: LocalidadFila[]): LocalidadResumen[] {
  const porClave = new Map<string, LocalidadResumen>();
  for (const f of filas) {
    const ubicada = ubicarLocalidad(f.ciudad, f.provincia);
    const clave = ubicada ? `${ubicada.departamentoId}|${ubicada.nombre}` : `?|${normalizar(f.ciudad)}`;
    const previa = porClave.get(clave);
    if (previa) {
      previa.viajes += f.viajes;
      previa.nos_visitaron += f.nos_visitaron;
      previa.alumnos += f.alumnos;
      previa.colegios += f.colegios;
    } else {
      porClave.set(clave, { ...f, ciudad: ubicada?.nombre ?? f.ciudad, ubicada });
    }
  }
  return [...porClave.values()].sort(
    (a, b) => b.viajes + b.nos_visitaron - (a.viajes + a.nos_visitaron) || a.ciudad.localeCompare(b.ciudad, "es"),
  );
}

// No vive bajo app/(app) a propósito: es un documento para imprimir/exportar
// a PDF, no una pantalla más del sidebar — sin el chrome de la app (menú,
// header, tema oscuro por defecto) que no tiene sentido en un papel para
// llevarle a directivos.
export default async function ReporteVisitasPage({
  searchParams,
}: {
  searchParams: Promise<{ anio?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const rol = (session.user as { rol: string }).rol;
  if (rol !== "administrador") redirectSinPermiso();

  const params = await searchParams;
  const anioActual = new Date().getFullYear();
  const anio =
    params.anio === "todos"
      ? 0
      : params.anio
        ? parseInt(params.anio, 10)
        : anioActual;

  const { organizacion, habilitado, stats, detalle, localidades, instituciones } =
    await withUser(session.user.id, async (tx) => {
      const [organizacion] = await tx<
        [
          {
            nombre: string;
            logo_url: string | null;
            visitas_habilitado: boolean;
          },
        ]
      >`
        select nombre, logo_url,
          seccion_visible(visitas_habilitado, secciones_solo_admin, 'visitas') as visitas_habilitado
        from organizacion where id = mi_organizacion_id()
      `;
      // Sesión vieja que ya no resuelve a ningún usuario/organización real.
      if (!organizacion) redirectSesionInvalida();

      // Mismo criterio que el reporte de Informes (ver app/(app)/informes/page.tsx):
      // "viaje" = visita_colegio o feria_expo, nos_visitan es al revés (vino
      // el colegio a la facultad).
      const [stats] = await tx<
        [
          {
            visitas_realizadas: number;
            colegios_visitados: number;
            alumnos_alcanzados: number;
            veces_viajamos: number;
            veces_nos_visitaron: number;
            visitas_pendientes: number;
            visitas_canceladas: number;
          },
        ]
      >`
        select
          count(*) filter (where estado = 'realizado')::int as visitas_realizadas,
          count(distinct colegio_id) filter (where estado = 'realizado' and tipo in ('visita_colegio', 'feria_expo'))::int as colegios_visitados,
          coalesce(sum(cant_alumnos) filter (where estado = 'realizado'), 0)::int as alumnos_alcanzados,
          count(*) filter (where estado = 'realizado' and tipo in ('visita_colegio', 'feria_expo'))::int as veces_viajamos,
          count(*) filter (where estado = 'realizado' and tipo = 'nos_visitan')::int as veces_nos_visitaron,
          count(*) filter (where estado in ('pendiente', 'confirmado', 'reprogramado'))::int as visitas_pendientes,
          count(*) filter (where estado = 'cancelado')::int as visitas_canceladas
        from visita_colegio
        where organizacion_id = mi_organizacion_id()
          and (${anio} = 0 or extract(year from fecha) = ${anio})
      `;

      const detalle = await tx<DetalleVisita[]>`
        select
          v.id, v.fecha::text, c.nombre as colegio_nombre, c.ciudad, c.zona,
          v.tipo::text as tipo, v.estado::text as estado, v.cant_alumnos,
          v.contacto_nombre,
          coalesce(
            (
              select json_agg(u.nombre order by u.nombre)
              from visita_integrante vi
              join usuario u on u.id = vi.usuario_id
              where vi.visita_id = v.id
            ),
            '[]'
          ) as integrantes
        from visita_colegio v
        join colegio c on c.id = v.colegio_id
        where v.organizacion_id = mi_organizacion_id()
          and (${anio} = 0 or extract(year from v.fecha) = ${anio})
        order by v.fecha asc
      `;

      // Viajes (fuimos: visita_colegio, feria_expo) y nos_visitan van en
      // columnas separadas — mismo criterio que "Veces que viajamos" / "Nos
      // visitaron" de arriba. Los alumnos suman los dos.
      const localidades = await tx<LocalidadFila[]>`
        select
          c.ciudad, c.provincia,
          count(*) filter (where v.tipo in ('visita_colegio', 'feria_expo'))::int as viajes,
          count(*) filter (where v.tipo = 'nos_visitan')::int as nos_visitaron,
          coalesce(sum(v.cant_alumnos), 0)::int as alumnos,
          count(distinct v.colegio_id)::int as colegios
        from visita_colegio v
        join colegio c on c.id = v.colegio_id
        where v.organizacion_id = mi_organizacion_id()
          and v.estado = 'realizado'
          and nullif(trim(c.ciudad), '') is not null
          and (${anio} = 0 or extract(year from v.fecha) = ${anio})
        group by c.ciudad, c.provincia
      `;

      const instituciones = await tx<InstitucionFila[]>`
        select
          c.nombre, c.ciudad,
          count(*) filter (where v.tipo in ('visita_colegio', 'feria_expo'))::int as viajes,
          count(*) filter (where v.tipo = 'nos_visitan')::int as nos_visitaron,
          coalesce(sum(v.cant_alumnos), 0)::int as alumnos
        from visita_colegio v
        join colegio c on c.id = v.colegio_id
        where v.organizacion_id = mi_organizacion_id()
          and v.estado = 'realizado'
          and (${anio} = 0 or extract(year from v.fecha) = ${anio})
        group by c.id, c.nombre, c.ciudad
        order by alumnos desc, c.nombre asc
      `;

      return {
        organizacion,
        habilitado: organizacion.visitas_habilitado,
        stats,
        detalle: [...detalle],
        localidades: [...localidades],
        instituciones: [...instituciones],
      };
    });

  if (!habilitado) redirectSeccionDeshabilitada();

  const tituloAnio = anio === 0 ? "Todos los años" : String(anio);

  // ── Alcance geográfico ──
  const resumenLocalidades = agruparLocalidades(localidades);
  const ubicadas = resumenLocalidades.filter((l) => l.ubicada);
  const sinUbicar = resumenLocalidades.filter((l) => !l.ubicada);
  const masLejana = [...ubicadas]
    .filter((l) => l.viajes > 0)
    .sort((a, b) => b.ubicada!.km - a.ubicada!.km)[0];
  const localidadesSedeAlcanzadas = new Set(
    ubicadas
      .filter((l) => l.ubicada!.departamentoId === DEPTO_SEDE)
      .map((l) => l.ubicada!.nombre),
  );
  const porDepartamento = [
    ...ubicadas
      .reduce((m, l) => {
        const u = l.ubicada!;
        const clave = u.departamentoId;
        const fila = m.get(clave) ?? {
          departamento: u.departamento,
          provincia: u.provincia,
          localidades: 0,
          viajes: 0,
          nos_visitaron: 0,
          alumnos: 0,
          colegios: 0,
          sede: clave === DEPTO_SEDE,
        };
        fila.localidades += 1;
        fila.viajes += l.viajes;
        fila.nos_visitaron += l.nos_visitaron;
        fila.alumnos += l.alumnos;
        fila.colegios += l.colegios;
        m.set(clave, fila);
        return m;
      }, new Map<string, { departamento: string; provincia: string; localidades: number; viajes: number; nos_visitaron: number; alumnos: number; colegios: number; sede: boolean }>())
      .values(),
  ].sort((a, b) => Number(b.sede) - Number(a.sede) || b.alumnos - a.alumnos);

  return (
    <div className="min-h-screen bg-white text-neutral-900">
      <style>{`@page { margin: 1.5cm; }`}</style>
      <div className="mx-auto flex max-w-4xl flex-col gap-8 p-8 print:p-0">
        <div className="flex items-center justify-between gap-4 print:hidden">
          <a
            href="/informes?tab=visitas"
            className="text-sm text-neutral-500 hover:text-neutral-800"
          >
            ← Volver a Informes
          </a>
          <ImprimirBoton />
        </div>

        <header className="flex flex-col gap-1 border-b border-neutral-300 pb-4">
          {organizacion?.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={organizacion.logo_url}
              alt=""
              className="mb-2 h-12 w-auto object-contain"
            />
          )}
          <h1 className="text-2xl font-bold">Reporte de Visitas a Colegios</h1>
          <p className="text-neutral-600">
            {organizacion?.nombre} · {tituloAnio}
          </p>
          <p className="text-xs text-neutral-400">
            Generado el{" "}
            {new Date().toLocaleDateString("es-AR", {
              day: "2-digit",
              month: "long",
              year: "numeric",
            })}
          </p>
        </header>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Visitas realizadas", stats.visitas_realizadas],
            ["Colegios visitados", stats.colegios_visitados],
            ["Alumnos alcanzados", stats.alumnos_alcanzados],
            ["Veces que viajamos", stats.veces_viajamos],
            ["Nos visitaron", stats.veces_nos_visitaron],
            ["Pendientes", stats.visitas_pendientes],
            ["Canceladas", stats.visitas_canceladas],
          ].map(([label, value]) => (
            <div
              key={label}
              className="rounded-lg border border-neutral-300 p-3"
            >
              <p className="text-xs text-neutral-500">{label}</p>
              <p className="text-xl font-semibold">{value}</p>
            </div>
          ))}
        </section>

        {/* ── Alcance en el mapa ── */}
        <section className="flex break-inside-avoid flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-semibold">Hasta dónde llegamos</h2>
            <p className="text-xs text-neutral-500">
              Departamento General San Martín (Villa María) y la región. Cada
              círculo es una localidad con visitas realizadas; el tamaño
              sigue a los alumnos alcanzados.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Localidades alcanzadas", String(resumenLocalidades.length)],
              ["Departamentos", String(porDepartamento.length)],
              [
                "Localidades del depto. Gral. San Martín",
                `${localidadesSedeAlcanzadas.size} de ${LOCALIDADES_DEPTO_SEDE.length}`,
              ],
              [
                "Lo más lejos que fuimos",
                masLejana ? `${masLejana.ciudad} · ${masLejana.ubicada!.km} km` : "—",
              ],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-neutral-300 p-3">
                <p className="text-xs text-neutral-500">{label}</p>
                <p className="text-lg font-semibold leading-tight">{value}</p>
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-lg border border-neutral-300">
            <MapaAlcance
              puntos={ubicadas.map((l) => ({
                localidad: l.ubicada!,
                viajes: l.viajes,
                nosVisitaron: l.nos_visitaron,
                alumnos: l.alumnos,
              }))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-neutral-600">
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-full bg-[#E05B22]/70" />
              Fuimos (visita al colegio o feria)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-full border-[1.5px] border-[#2563eb] bg-[#2563eb]/20" />
              Solo nos visitaron
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-full bg-[#94a3b8]" />
              Localidad del departamento sin visitas todavía
            </span>
            <span>★ Sede UTN FRVM · (n) = visitas realizadas · líneas punteadas: distancia desde Villa María</span>
          </div>
          {sinUbicar.length > 0 && (
            <p className="text-xs text-neutral-500">
              Fuera del mapa o sin ubicar (revisar cómo está escrita la
              localidad en el colegio):{" "}
              {sinUbicar.map((l) => l.ciudad).join(", ")}.
            </p>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Detalle de visitas</h2>
          {/* table-fixed + anchos por columna: sin esto una fila con un
              nombre de contacto o lista de integrantes larga estira la
              tabla más allá del contenedor centrado — visualmente "toda la
              información se va para el costado" en vez de quedar centrada
              en la hoja. overflow-x-auto es solo la red de seguridad.
              Fecha necesita 8ch reales para "31/12/2026" sin arrancar a
              tallar el ancho de Colegio — con un 8% se quedaba corta
              (table-fixed no encoge el contenido, lo desborda por encima
              del padding) y la fecha terminaba pegada al nombre del
              colegio, sin espacio visible entre columnas. px-2 (en vez de
              solo pr-2) le da a cada columna aire de los dos lados. Fecha/
              Tipo/Estado van centradas por ser valores cortos y fijos —
              Colegio/Localidad/Integrantes/Contacto quedan a la izquierda
              (texto libre, se lee mejor así) y Alumnos a la derecha (es un
              número, mismo criterio que la tabla de "Visitas por
              localidad" de abajo). */}
          <div className="overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-xs">
              <colgroup>
                <col className="w-[10%]" />
                <col className="w-[18%]" />
                <col className="w-[11%]" />
                <col className="w-[10%]" />
                <col className="w-[9%]" />
                <col className="w-[9%]" />
                <col className="w-[19%]" />
                <col className="w-[14%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-neutral-400 text-left text-neutral-500">
                  <th className="px-2 py-1.5 text-center">Fecha</th>
                  <th className="px-2 py-1.5">Colegio</th>
                  <th className="px-2 py-1.5">Localidad</th>
                  <th className="px-2 py-1.5 text-center">Tipo</th>
                  <th className="px-2 py-1.5 text-center">Estado</th>
                  <th className="px-2 py-1.5 text-right">Alumnos</th>
                  <th className="px-2 py-1.5">Integrantes</th>
                  <th className="px-2 py-1.5">Contacto</th>
                </tr>
              </thead>
              <tbody>
                {detalle.map((v) => (
                  <tr
                    key={v.id}
                    className="break-inside-avoid border-b border-neutral-200 align-top"
                  >
                    <td className="px-2 py-1.5 text-center whitespace-nowrap">
                      {new Date(v.fecha + "T00:00:00").toLocaleDateString(
                        "es-AR",
                      )}
                    </td>
                    <td className="px-2 py-1.5 break-words">
                      {v.colegio_nombre}
                    </td>
                    <td className="px-2 py-1.5 break-words">
                      {v.ciudad ?? "—"}
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      {labelTipoVisita(v.tipo)}
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      {labelEstadoVisita(v.estado)}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      {v.cant_alumnos ?? "—"}
                    </td>
                    <td className="px-2 py-1.5 break-words">
                      {v.integrantes.join(", ") || "—"}
                    </td>
                    <td className="px-2 py-1.5 break-words">
                      {v.contacto_nombre ?? "—"}
                    </td>
                  </tr>
                ))}
                {detalle.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-6 text-center text-neutral-400"
                    >
                      No hay visitas cargadas{anio !== 0 ? ` en ${anio}` : ""}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="flex break-inside-avoid flex-col gap-2">
          <h2 className="font-semibold">Por departamento</h2>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-400 text-left text-xs text-neutral-500">
                <th className="py-1.5 pr-2">Departamento</th>
                <th className="py-1.5 pr-2 text-right">Localidades</th>
                <th className="py-1.5 pr-2 text-right">Instituciones</th>
                <th className="py-1.5 pr-2 text-right">Fuimos</th>
                <th className="py-1.5 pr-2 text-right">Nos visitaron</th>
                <th className="py-1.5 text-right">Alumnos</th>
              </tr>
            </thead>
            <tbody>
              {porDepartamento.map((d) => (
                <tr
                  key={`${d.provincia}-${d.departamento}`}
                  className={`border-b border-neutral-200 ${d.sede ? "font-medium" : ""}`}
                >
                  <td className="py-1.5 pr-2">
                    {d.departamento}
                    <span className="text-xs font-normal text-neutral-500"> · {d.provincia}</span>
                  </td>
                  <td className="py-1.5 pr-2 text-right">{d.localidades}</td>
                  <td className="py-1.5 pr-2 text-right">{d.colegios}</td>
                  <td className="py-1.5 pr-2 text-right">{d.viajes || "—"}</td>
                  <td className="py-1.5 pr-2 text-right">{d.nos_visitaron || "—"}</td>
                  <td className="py-1.5 text-right">{d.alumnos || "—"}</td>
                </tr>
              ))}
              {porDepartamento.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-neutral-400">
                    Sin datos.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="flex break-inside-avoid flex-col gap-2">
          <h2 className="font-semibold">Por localidad</h2>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-400 text-left text-xs text-neutral-500">
                <th className="py-1.5 pr-2">Localidad</th>
                <th className="py-1.5 pr-2 text-right">Distancia</th>
                <th className="py-1.5 pr-2 text-right">Instituciones</th>
                <th className="py-1.5 pr-2 text-right">Fuimos</th>
                <th className="py-1.5 pr-2 text-right">Nos visitaron</th>
                <th className="py-1.5 text-right">Alumnos</th>
              </tr>
            </thead>
            <tbody>
              {resumenLocalidades.map((l) => (
                <tr key={`${l.ubicada?.departamentoId ?? "?"}-${l.ciudad}`} className="border-b border-neutral-200">
                  <td className="py-1.5 pr-2">
                    {l.ciudad}
                    {l.ubicada && (
                      <span className="text-xs text-neutral-500"> · {l.ubicada.departamento}</span>
                    )}
                  </td>
                  <td className="py-1.5 pr-2 text-right whitespace-nowrap">
                    {l.ubicada ? `${l.ubicada.km} km` : "—"}
                  </td>
                  <td className="py-1.5 pr-2 text-right">{l.colegios}</td>
                  <td className="py-1.5 pr-2 text-right">{l.viajes || "—"}</td>
                  <td className="py-1.5 pr-2 text-right">{l.nos_visitaron || "—"}</td>
                  <td className="py-1.5 text-right">{l.alumnos || "—"}</td>
                </tr>
              ))}
              {resumenLocalidades.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-neutral-400">
                    Sin datos.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Instituciones alcanzadas</h2>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-400 text-left text-xs text-neutral-500">
                <th className="py-1.5 pr-2">Institución</th>
                <th className="py-1.5 pr-2">Localidad</th>
                <th className="py-1.5 pr-2 text-right">Fuimos</th>
                <th className="py-1.5 pr-2 text-right">Nos visitaron</th>
                <th className="py-1.5 text-right">Alumnos</th>
              </tr>
            </thead>
            <tbody>
              {instituciones.map((c, i) => (
                <tr key={i} className="break-inside-avoid border-b border-neutral-200">
                  <td className="py-1.5 pr-2">{c.nombre}</td>
                  <td className="py-1.5 pr-2">{c.ciudad ?? "—"}</td>
                  <td className="py-1.5 pr-2 text-right">{c.viajes || "—"}</td>
                  <td className="py-1.5 pr-2 text-right">{c.nos_visitaron || "—"}</td>
                  <td className="py-1.5 text-right">{c.alumnos || "—"}</td>
                </tr>
              ))}
              {instituciones.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-neutral-400">
                    Sin datos.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
