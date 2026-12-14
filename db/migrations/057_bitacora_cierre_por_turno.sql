-- Bitácora con cierre por turno.
--
-- El turno mañana (8 a 12) cierra su bitácora a las 13:00 y el turno tarde
-- (14 a 21) a las 22:00. Al cierre:
--   - si la persona ya guardó algo (a mano o con el guardado automático de la
--     card mientras escribe), queda eso;
--   - si nunca la tocó, se guarda sola con lo precargado (tareas y subtareas
--     que completó ese día + comentarios que dejó); si eso también está
--     vacío, el día queda sin bitácora;
--   - y queda bloqueada: el otro turno lee lo que quedó, nadie lo cambia
--     después.
--
-- El turno de cada persona sale del cronograma de ese día (tabla turno, con
-- las ausencias y cambios de excepcion_turno): si todos los turnos que cubre
-- ese día empiezan antes de las 13, es de la mañana; si cubre alguno de la
-- tarde, o no tiene turno cargado ese día, cierra a las 22.
--
-- No hay cron (mismo criterio que 051_visitas_auto_realizadas.sql):
-- cerrar_bitacoras_vencidas() se llama al cargar /hoy, dentro de withUser —
-- current_date/localtime salen en la zona horaria de la organización. Como
-- el turno siguiente ve la bitácora recién al abrir /hoy, que se materialice
-- en ese momento y no a las 13:00 en punto da el mismo resultado.

alter table bitacora_diaria
  add column guardada_automaticamente boolean not null default false;

-- Hora local de cierre de la bitácora de p_usuario en p_fecha.
create or replace function bitacora_hora_cierre(p_usuario uuid, p_fecha date)
returns time
language sql
stable
security definer
set search_path = public
as $$
  with turnos_del_dia as (
    -- Sus turnos fijos de ese día de la semana, salvo que ese día haya
    -- marcado ausencia o cambio de turno.
    select t.hora_inicio
    from turno t
    where t.usuario_id = p_usuario
      and t.dia_semana = (extract(isodow from p_fecha)::int - 1)
      and t.vigente_desde <= p_fecha
      and (t.vigente_hasta is null or t.vigente_hasta >= p_fecha)
      and not exists (
        select 1 from excepcion_turno e
        where e.usuario_id = p_usuario
          and e.fecha = p_fecha
          and e.tipo in ('ausencia', 'cambio')
      )
    union all
    -- Los turnos de otra persona que cubre ese día como reemplazo.
    select t.hora_inicio
    from excepcion_turno e
    join turno t on t.usuario_id = e.usuario_id
    where e.usuario_reemplazo_id = p_usuario
      and e.fecha = p_fecha
      and e.tipo = 'cambio'
      and t.dia_semana = (extract(isodow from p_fecha)::int - 1)
      and t.vigente_desde <= p_fecha
      and (t.vigente_hasta is null or t.vigente_hasta >= p_fecha)
  )
  select case
    when exists (select 1 from turnos_del_dia)
      and not exists (select 1 from turnos_del_dia where hora_inicio >= time '13:00')
      then time '13:00'
    else time '22:00'
  end
$$;

-- ¿Ya pasó el cierre de la bitácora de p_usuario en p_fecha?
create or replace function bitacora_cerrada(p_usuario uuid, p_fecha date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_fecha < current_date
    or (p_fecha = current_date and localtime >= bitacora_hora_cierre(p_usuario, p_fecha))
$$;

-- Texto precargado de "Qué hice" para p_usuario en p_fecha: tareas y
-- subtareas que completó ese día y comentarios que dejó. Antes se armaba en
-- app/(app)/hoy/page.tsx; vive acá para que el cierre automático guarde
-- exactamente lo mismo que la card le mostraba. Null si no hay nada.
create or replace function bitacora_texto_precargado(p_usuario uuid, p_fecha date)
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
    select c.creado_en, 3,
      '- Comentario en "' || t.titulo || '": '
        || case when length(c.contenido) > 80 then left(c.contenido, 80) || '…' else c.contenido end
    from comentario c
    join tarea t on t.id = c.tarea_id
    where c.autor_id = p_usuario
      and c.creado_en::date = p_fecha
  )
  select string_agg(linea, e'\n' order by orden, momento)
  from lineas
  -- security definer: solo para integrantes de la propia organización.
  where exists (
    select 1 from usuario u
    where u.id = p_usuario and u.organizacion_id = mi_organizacion_id()
  )
$$;

-- Guarda con lo precargado la bitácora de quien no la cargó, para cada día
-- (de la última semana) cuyo cierre ya pasó. security definer porque las
-- policies de bitacora_diaria solo dejan escribir la propia.
create or replace function cerrar_bitacoras_vencidas()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  cantidad integer;
begin
  with candidatos as (
    select u.id as usuario_id, u.organizacion_id, d::date as fecha
    from usuario u
    cross join generate_series(
      -- Desde hoy hacia adelante: las bitácoras de antes de este cambio no
      -- se rellenan.
      greatest(current_date - 7, date '2026-12-02'),
      current_date,
      interval '1 day'
    ) d
    where u.organizacion_id = mi_organizacion_id()
      and u.estado = 'activo'
      and not u.es_cuenta_generica
      and not u.oculto
      and not exists (
        select 1 from bitacora_diaria b
        where b.usuario_id = u.id and b.fecha = d::date
      )
  ),
  a_guardar as (
    select c.*, bitacora_texto_precargado(c.usuario_id, c.fecha) as hecho
    from candidatos c
    where bitacora_cerrada(c.usuario_id, c.fecha)
  ),
  insertadas as (
    insert into bitacora_diaria (organizacion_id, usuario_id, fecha, hecho, guardada_automaticamente)
    select organizacion_id, usuario_id, fecha, hecho, true
    from a_guardar
    where hecho is not null
    on conflict (usuario_id, fecha) do nothing
    returning 1
  )
  select count(*) into cantidad from insertadas;
  return cantidad;
end;
$$;

-- Bloqueo después del cierre también en la base, no solo en la acción.
drop policy "bitacora_insert" on bitacora_diaria;
drop policy "bitacora_update" on bitacora_diaria;

create policy "bitacora_insert"
  on bitacora_diaria for insert
  with check (
    organizacion_id = mi_organizacion_id()
    and usuario_id = mi_usuario_id()
    and not bitacora_cerrada(usuario_id, fecha)
  );

create policy "bitacora_update"
  on bitacora_diaria for update
  using (
    organizacion_id = mi_organizacion_id()
    and usuario_id = mi_usuario_id()
    and not bitacora_cerrada(usuario_id, fecha)
  )
  with check (
    organizacion_id = mi_organizacion_id()
    and usuario_id = mi_usuario_id()
    and not bitacora_cerrada(usuario_id, fecha)
  );
