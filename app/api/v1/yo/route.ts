import { rutaApi } from "@/lib/api/ruta";
import { apiYo } from "@/lib/api/consultas";

// Para probar el token: a quién pertenece y qué secciones ve.
export const GET = rutaApi(({ usuarioId }) => apiYo(usuarioId));
