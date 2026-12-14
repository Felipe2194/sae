import { errorApi, rutaApi } from "@/lib/api/ruta";
import { apiTareas, leerEntero } from "@/lib/api/consultas";

// Mis tareas abiertas (vencidas / para hoy / próximas, igual que /hoy) y las
// que se completaron en los últimos `dias`.
export const GET = rutaApi(({ usuarioId }, params) => {
  const dias = leerEntero(params.get("dias"), 7, 1, 90);
  if (dias === null) return Promise.resolve(errorApi(400, "parametro_invalido", "`dias` debe ser un entero entre 1 y 90."));
  return apiTareas(usuarioId, dias);
});
