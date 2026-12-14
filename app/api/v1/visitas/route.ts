import { errorApi, rutaApi } from "@/lib/api/ruta";
import { apiVisitas, leerDia } from "@/lib/api/consultas";

// Visitas a colegios de hoy, mañana o ambos días.
export const GET = rutaApi(async ({ usuarioId }, params) => {
  const dia = leerDia(params.get("dia"), "ambos");
  if (dia === null) return errorApi(400, "parametro_invalido", "`dia` debe ser hoy, manana o ambos.");
  const resultado = await apiVisitas(usuarioId, dia);
  if ("seccionDeshabilitada" in resultado) {
    return errorApi(403, "seccion_deshabilitada", "La sección Visitas no está habilitada para tu cuenta.");
  }
  return resultado;
});
