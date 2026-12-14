-- Bitácora: los comentarios entran completos en lo precargado de "Qué hice".
--
-- 057 los cortaba en 80 caracteres ("…") para que la lista no se hiciera
-- larga. Pero ese texto es el que se guarda solo al cierre del turno y el
-- que lee el resto del equipo en "Bitácora del equipo" (/hoy): con el corte,
-- para saber qué se había comentado había que ir a buscar la tarea al
-- tablero. Ahora la card del equipo se compacta sola cuando una entrada es
-- larga (con "Leer todo"), así que el texto puede ir entero.
--
-- El armado pasa a una función interna sin el control de organización
-- (bitacora_lineas_precargadas), para poder rehacer acá las bitácoras ya
-- guardadas solas, donde no hay sesión y mi_organizacion_id() es null. Solo
-- la puede llamar el dueño (las funciones security definer de abajo): no se
-- expone a sae_app.

create or replace function bitacora_lineas_precargadas(p_usuario uuid, p_fecha date)
returns text
language sql
stable
security definer
set search_path = public
as $$
  with lineas as (
    -- Tareas que completó (completada_por, ver 052_completada_por.sql) —
    -- incluye las "para todos" y las sin dueño. Si no se sabe quién la
    -- completó, cuenta para responsable/asignados.
    select t.completada_en as momento, 1 as orden, '- ' || t.titulo as linea
    from tarea t
    where (
        t.completada_por = p_usuario
        or (
          t.completada_por is null
          and (
            t.responsable_id = p_usuario
            or exists (select 1 from tarea_asignado ta where ta.tarea_id = t.id and ta.usuario_id = p_usuario)
          )
        )
      )
      and t.estado = 'hecha'
      and t.completada_en::date = p_fecha
      and t.archivada = false
    union all
    select s.completada_en, 2, '- ' || s.titulo || ' (en "' || t.titulo || '")'
    from subtarea s
    join tarea t on t.id = s.tarea_id
    where (
        s.completada_por = p_usuario
        or (
          s.completada_por is null
          and (
            t.responsable_id = p_usuario
            or exists (select 1 from tarea_asignado ta where ta.tarea_id = t.id and ta.usuario_id = p_usuario)
          )
        )
      )
      and s.hecha = true
      and s.completada_en::date = p_fecha
    union all
    -- Comentarios completos (antes: los primeros 80 caracteres).
    select c.creado_en, 3, '- Comentario en "' || t.titulo || '": ' || c.contenido
    from comentario c
    join tarea t on t.id = c.tarea_id
    where c.autor_id = p_usuario
      and c.creado_en::date = p_fecha
  )
  select string_agg(linea, e'\n' order by orden, momento)
  from lineas
$$;

revoke execute on function bitacora_lineas_precargadas(uuid, date) from public;

create or replace function bitacora_texto_precargado(p_usuario uuid, p_fecha date)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select bitacora_lineas_precargadas(p_usuario, p_fecha)
  -- security definer: solo para integrantes de la propia organización.
  where exists (
    select 1 from usuario u
    where u.id = p_usuario and u.organizacion_id = mi_organizacion_id()
  )
$$;

-- Las bitácoras que ya se guardaron solas con algún comentario cortado se
-- rehacen con el texto completo. Solo las automáticas (esas nadie las
-- escribió a mano: después del cierre no se pueden editar) y solo si el
-- texto nuevo no quedó vacío (por ejemplo, si después archivaron la tarea).
update bitacora_diaria b
set hecho = nuevo.hecho
from (
  select id, bitacora_lineas_precargadas(usuario_id, fecha) as hecho
  from bitacora_diaria
  where guardada_automaticamente
    and hecho like '%…%'
) nuevo
where b.id = nuevo.id
  and nuevo.hecho is not null;
