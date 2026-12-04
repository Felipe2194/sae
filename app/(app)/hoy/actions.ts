'use server';

import { ErrorDeUsuario } from "@/lib/errores";
import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { withUser } from '@/lib/db';

export async function toggleTarea(tareaId: string, estadoActual: string) {
  const session = await auth();
  if (!session?.user) throw new ErrorDeUsuario('No autenticado');

  const nuevoEstado = estadoActual === 'hecha' ? 'por_hacer' : 'hecha';
  const completadaEn = nuevoEstado === 'hecha' ? new Date() : null;

  await withUser(session.user.id, async (tx) => {
    await tx`
      update tarea
      set estado = ${nuevoEstado},
          completada_en = ${completadaEn}
      where id = ${tareaId}
        and organizacion_id = mi_organizacion_id()
    `;
  });

  revalidatePath('/hoy');
}

// Devuelve { error } en vez de tirar: en producción Next oculta el mensaje
// de un throw en una server action ("Minified React error #441") y la card
// no tendría cómo avisar que no se guardó.
//
// La card la llama sola mientras se escribe (guardado automático). Se acepta
// guardarla vacía: si alguien borró a propósito lo precargado, el cierre
// automático no se lo vuelve a poner (ver 057_bitacora_cierre_por_turno.sql).
// Pasado el cierre de su turno (13:00 mañana, 22:00 tarde) queda bloqueada.
export async function guardarBitacora(input: {
  hecho: string;
  pendiente: string;
  observaciones: string;
}): Promise<{ error: string | null; cerrada?: boolean }> {
  const session = await auth();
  if (!session?.user) return { error: 'La sesión venció. Volvé a ingresar.' };

  try {
    const cierre = await withUser(session.user.id, async (tx) => {
      const [estado] = await tx<[{ cerrada: boolean; hora: string }]>`
        select
          bitacora_cerrada(mi_usuario_id(), current_date) as cerrada,
          to_char(bitacora_hora_cierre(mi_usuario_id(), current_date), 'HH24:MI') as hora
      `;
      if (estado.cerrada) return estado.hora;
      await tx`
        insert into bitacora_diaria (organizacion_id, usuario_id, fecha, hecho, pendiente, observaciones)
        values (
          mi_organizacion_id(), mi_usuario_id(), current_date,
          ${input.hecho || null}, ${input.pendiente || null}, ${input.observaciones || null}
        )
        on conflict (usuario_id, fecha) do update
        set hecho = excluded.hecho,
            pendiente = excluded.pendiente,
            observaciones = excluded.observaciones
      `;
      return null;
    });
    if (cierre) {
      return {
        error: `La bitácora de hoy cerró a las ${cierre}; ya no se puede editar.`,
        cerrada: true,
      };
    }
  } catch (e) {
    console.error('guardarBitacora', e);
    return { error: 'No se pudo guardar la bitácora. Probá de nuevo.' };
  }

  revalidatePath('/hoy');
  return { error: null };
}

// Bloc de notas de los administradores (ver 058_bloc_notas_admin.sql): una
// sola nota por persona, sin cierre. La card la llama sola mientras se
// escribe. No revalida /hoy: el texto ya está en la card y re-renderizar
// toda la página en cada guardado no aporta nada.
export async function guardarBlocNotas(
  contenido: string,
): Promise<{ error: string | null }> {
  const session = await auth();
  if (!session?.user) return { error: 'La sesión venció. Volvé a ingresar.' };
  if (contenido.length > 20000) {
    return { error: 'La nota es demasiado larga (máximo 20.000 caracteres).' };
  }

  try {
    await withUser(session.user.id, async (tx) => {
      await tx`
        insert into bloc_notas (usuario_id, organizacion_id, contenido)
        values (mi_usuario_id(), mi_organizacion_id(), ${contenido})
        on conflict (usuario_id) do update
        set contenido = excluded.contenido,
            actualizado_en = now()
      `;
    });
  } catch (e) {
    console.error('guardarBlocNotas', e);
    return { error: 'No se pudo guardar la nota. Probá de nuevo.' };
  }
  return { error: null };
}

// Lo último guardado del bloc. La card lo pide al montarse: si /hoy vino del
// caché del navegador (volver atrás, otra pestaña), el contenido que trae la
// página puede ser viejo, y seguir editando sobre eso pisaría lo guardado.
export async function leerBlocNotas(): Promise<{ contenido: string | null }> {
  const session = await auth();
  if (!session?.user) return { contenido: null };
  try {
    const [fila] = await withUser(session.user.id, (tx) =>
      tx<[{ contenido: string }?]>`
        select contenido from bloc_notas where usuario_id = mi_usuario_id()
      `,
    );
    return { contenido: fila?.contenido ?? "" };
  } catch (e) {
    console.error('leerBlocNotas', e);
    return { contenido: null };
  }
}
