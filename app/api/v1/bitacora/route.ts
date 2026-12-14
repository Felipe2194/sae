import { errorApi, rutaApi } from "@/lib/api/ruta";
import { apiBitacora } from "@/lib/api/consultas";

// Bitácora del día: la mía y la del resto del equipo. Sin `fecha`, lo mismo
// que muestra /hoy (incluye el turno anterior mientras no arrancó el
// siguiente); con `fecha=YYYY-MM-DD`, todas las de ese día (hasta 90 días).
export const GET = rutaApi(async ({ usuarioId }, params) => {
  const fecha = params.get("fecha") || null;
  if (fecha !== null && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return errorApi(400, "parametro_invalido", "`fecha` debe tener el formato YYYY-MM-DD.");
  }
  // Ida y vuelta: Date acepta "2026-11-31" (lo pasa al 1/12) y Postgres no.
  if (
    fecha !== null &&
    (Number.isNaN(Date.parse(fecha + "T00:00:00Z")) ||
      new Date(fecha + "T00:00:00Z").toISOString().slice(0, 10) !== fecha)
  ) {
    return errorApi(400, "parametro_invalido", "`fecha` no es una fecha válida.");
  }
  const resultado = await apiBitacora(usuarioId, fecha);
  if ("fechaFueraDeRango" in resultado) {
    return errorApi(400, "parametro_invalido", "`fecha` tiene que estar entre hace 90 días y hoy.");
  }
  return resultado;
});
