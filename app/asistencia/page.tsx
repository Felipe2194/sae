import type { Metadata } from "next";
import { AsistenciaForm } from "./asistencia-form";

export const metadata: Metadata = { title: "Asistencia · SAE" };

// Página pública a la que entran los becados desde el celular para dar el
// presente en una actividad (ver actions.ts). Fondo claro y colores fijos,
// mismo criterio que app/inscripcion-viaje: la abre gente de afuera del
// sistema y tiene que verse igual con cualquier tema.
export default function AsistenciaPage() {
  return (
    <div className="flex flex-1 items-start justify-center bg-neutral-100 p-4 sm:items-center sm:p-6">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="h-2 w-full bg-orange-500" />
        <div className="flex flex-col items-center gap-2 px-6 pt-6 pb-2 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/LogoUTN.png" alt="" width={160} className="object-contain" />
          <h1 className="text-xl font-bold text-neutral-900">Asistencia a actividades de becas</h1>
          <p className="text-sm text-neutral-600">
            Poné tu DNI y el código que dijeron en la actividad. Te vamos a pedir la ubicación del
            celular para confirmar que estás en el lugar.
          </p>
        </div>
        <div className="px-6 pb-6">
          <AsistenciaForm />
        </div>
      </div>
    </div>
  );
}
