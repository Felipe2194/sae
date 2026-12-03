-- Bloc de notas personal para administradores.
--
-- Los administradores no hacen tareas del día a día como el resto del
-- equipo, así que en /hoy no llenan la "Bitácora del día": en su lugar
-- tienen un bloc de notas propio para anotar pendientes y recordatorios.
-- No es por día: es una sola nota por persona que queda guardada hasta que
-- la borren. La "Bitácora del equipo" la siguen viendo igual.
--
-- La excepción es el superadmin de plataforma (es_superadmin): ese sigue
-- con su bitácora como cualquier integrante.

create table bloc_notas (
  usuario_id      uuid primary key references usuario (id) on delete cascade,
  organizacion_id uuid not null references organizacion (id),
  contenido       text not null default '',
  actualizado_en  timestamptz not null default now()
);

alter table bloc_notas enable row level security;

-- Privado: cada quien lee y escribe solo el suyo.
create policy "bloc_notas_select" on bloc_notas for select
  using (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id());
create policy "bloc_notas_insert" on bloc_notas for insert
  with check (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id());
create policy "bloc_notas_update" on bloc_notas for update
  using (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id())
  with check (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id());

grant select, insert, update on bloc_notas to sae_app;

-- ¿Esta persona usa el bloc de notas en vez de la bitácora?
create or replace function usa_bloc_notas(p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select u.rol = 'administrador' and not u.es_superadmin
     from usuario u where u.id = p_usuario),
    false
  )
$$;

-- El cierre automático de bitácoras (057) ya no les genera bitácora a
-- quienes usan el bloc de notas. Misma función que en 057 con un filtro más.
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
      and not (u.rol = 'administrador' and not u.es_superadmin)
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
