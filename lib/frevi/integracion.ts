// ÚNICO archivo de lib/frevi que depende de cómo está hecho SAE por dentro
// (Auth.js, requireSeccion, withUser). El resto de lib/frevi no sabe nada de eso.
//
// Dos bases: la sesión, la sección y los roles de Frevi están en la de SAE
// (Neon); todo lo demás de Frevi, en su base propia (Supabase, ver
// lib/frevi/db-frevi.ts). Por cada pregunta, Neon recibe solo la consulta de
// permisos, que ya hacía cualquier pantalla de SAE.

import { requireSeccion } from "@/lib/sesion";
import { withUser } from "@/lib/db";
import { esErrorDeUsuario } from "@/lib/errores";

/** Clave de la sección en lib/secciones.ts (columna organizacion.frevi_habilitado). */
export const CLAVE_SECCION_FREVI = "frevi";

export interface SesionFrevi {
  usuarioId: string;
  organizacionId: string;
  rol: string;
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
 * Exige sesión, la sección Frevi visible para el usuario (activada y, si es
 * "solo administradores", que lo sea) y un rol de Frevi. Devuelve también la
 * organización, que es la que se fija en la base de Frevi.
 * requireSeccion() tira ErrorDeUsuario, pensado para Server Actions; en una ruta
 * de API eso terminaba en un 500, así que acá se traduce a 401 / 403.
 */
export async function sesionFrevi(): Promise<SesionFrevi> {
  let usuarioId: string;
  try {
    usuarioId = (await requireSeccion(CLAVE_SECCION_FREVI)).user.id;
  } catch (e) {
    if (esErrorDeUsuario(e)) {
      const mensaje = (e as Error).message;
      throw new ErrorAccesoFrevi(mensaje.startsWith("La sesión venció") ? 401 : 403, mensaje);
    }
    throw e;
  }

  const fila = await withUser(usuarioId, async (tx) => {
    const [f] = await tx<{ organizacion_id: string; rol: string | null }[]>`
      select mi_organizacion_id() as organizacion_id,
             coalesce((select rol from frevi_roles where usuario_id = mi_usuario_id()
              order by array_position(array['admin', 'aprobador', 'editor', 'probador'], rol) limit 1),
              -- Un administrador de SAE sin rol propio cuenta como admin de Frevi
              -- (igual podría dárselo: la política de frevi_roles se lo permite).
              case when mi_rol() = 'administrador' then 'admin' end) as rol
    `;
    return f;
  });
  if (!fila?.organizacion_id) throw new ErrorAccesoFrevi(401, "La sesión venció. Volvé a ingresar.");
  if (!fila.rol) {
    throw new ErrorAccesoFrevi(403, "No tenés un rol en Frevi. Pedíselo a quien administra la sección.");
  }
  return { usuarioId, organizacionId: fila.organizacion_id, rol: fila.rol };
}
