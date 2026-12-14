import { errorApi, rutaApi } from "@/lib/api/ruta";
import { apiCalendario, leerDia } from "@/lib/api/consultas";

// Eventos del Google Calendar de la organización para hoy, mañana o ambos.
export const GET = rutaApi(({ usuarioId }, params) => {
  const dia = leerDia(params.get("dia"), "ambos");
  if (dia === null) return Promise.resolve(errorApi(400, "parametro_invalido", "`dia` debe ser hoy, manana o ambos."));
  return apiCalendario(usuarioId, dia);
});
