// ÚNICO archivo de lib/frevi que depende de cómo está hecho SAE por dentro
// (Auth.js, requireSeccion, withUser). El resto de lib/frevi no sabe nada de eso.

import { requireSeccion } from "@/lib/sesion";
import { withUser } from "@/lib/db";
import { esErrorDeUsuario } from "@/lib/errores";
import type { Db } from "./repo";

/** Clave de la sección en lib/secciones.ts (columna organizacion.frevi_habilitado). */
export const CLAVE_SECCION_FREVI = "frevi";

/** Preguntas por usuario y por hora en el chat de prueba. */
export const LIMITE_PREGUNTAS_POR_HORA = 60;

export interface SesionFrevi {
  usuarioId: string;
}

/** Error de acceso con el estado HTTP que tiene que devolver la ruta. */
export class ErrorAccesoFrevi extends Error {
  constructor(
    readonly estado: 401 | 403,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

/**
 * Exige sesión iniciada y la sección Frevi visible para el usuario (activada y,
 * si es "solo administradores", que quien pregunta lo sea).
 * requireSeccion() tira ErrorDeUsuario, pensado para Server Actions; en una ruta
 * de API eso terminaba en un 500, así que acá se traduce a 401 / 403.
 */
export async function sesionFrevi(): Promise<SesionFrevi> {
  try {
    const sesion = await requireSeccion(CLAVE_SECCION_FREVI);
    return { usuarioId: sesion.user.id };
  } catch (e) {
    if (esErrorDeUsuario(e)) {
      const mensaje = (e as Error).message;
      throw new ErrorAccesoFrevi(mensaje.startsWith("La sesión venció") ? 401 : 403, mensaje);
    }
    throw e;
  }
}

/**
 * Corre `fn` dentro de withUser(): transacción como sae_app con app.user_id
 * cargado, para que apliquen las políticas RLS de la migración 061.
 */
export function conUsuario<T>(usuarioId: string, fn: (db: Db) => Promise<T>): Promise<T> {
  return withUser(usuarioId, fn);
}
