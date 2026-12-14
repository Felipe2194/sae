import { errorApi, rutaApi } from "@/lib/api/ruta";
import { apiNovedades, leerEntero } from "@/lib/api/consultas";

// Notas cargadas en los proyectos/áreas (lo mismo que el banner "última
// novedad" de /hoy, pero todas las del período).
export const GET = rutaApi(({ usuarioId }, params) => {
  const dias = leerEntero(params.get("dias"), 7, 1, 90);
  const limite = leerEntero(params.get("limite"), 20, 1, 100);
  if (dias === null) return Promise.resolve(errorApi(400, "parametro_invalido", "`dias` debe ser un entero entre 1 y 90."));
  if (limite === null) return Promise.resolve(errorApi(400, "parametro_invalido", "`limite` debe ser un entero entre 1 y 100."));
  return apiNovedades(usuarioId, dias, limite);
});
