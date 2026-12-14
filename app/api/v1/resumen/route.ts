import { rutaApi } from "@/lib/api/ruta";
import { apiResumen } from "@/lib/api/consultas";

// Todo lo de hoy y mañana en un solo pedido: novedades de la última semana,
// mis tareas, visitas y agenda de Google Calendar.
export const GET = rutaApi(({ usuarioId }) => apiResumen(usuarioId));
