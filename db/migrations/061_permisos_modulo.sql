-- Permisos por módulo: quién del equipo puede ver o editar Becas, Seminario
-- de Ingreso y Mails. Hasta ahora había solo dos roles para toda la
-- organización (administrador / miembro) y cualquier miembro veía el padrón
-- completo de becas. Con unos 2000 alumnos y sus datos personales, cada
-- módulo pasa a necesitar un permiso explícito.
--
-- - Administrador ve y edita todo, sin necesidad de fila acá.
-- - lector: ve el módulo. editor: además carga, edita, importa y envía.
-- - Los docentes del seminario no van acá: se asignan por comisión en el
--   propio módulo (cada uno carga solo las notas de lo suyo).
-- - La sección además tiene que estar habilitada en Configuración
--   (seccion_visible): el permiso no la prende sola.

create table usuario_permiso (
  usuario_id uuid not null references usuario (id) on delete cascade,
  organizacion_id uuid not null references organizacion (id),
  modulo text not null check (modulo in ('becas', 'seminario', 'mails')),
  nivel text not null check (nivel in ('lector', 'editor')),
  otorgado_por uuid references usuario (id) on delete set null,
  otorgado_en timestamptz not null default now(),
  primary key (usuario_id, modulo)
);

create index usuario_permiso_org_idx on usuario_permiso (organizacion_id);

-- security definer: las políticas de otras tablas la llaman sin que quien
-- consulta tenga que poder leer usuario_permiso de otros.
create or replace function tengo_permiso(p_modulo text, p_nivel text default 'lector')
returns boolean
stable language sql security definer set search_path = public as $$
  select coalesce(mi_rol() = 'administrador', false)
    or exists (
      select 1 from usuario_permiso up
      where up.usuario_id = mi_usuario_id()
        and up.organizacion_id = mi_organizacion_id()
        and up.modulo = p_modulo
        and (p_nivel = 'lector' or up.nivel = 'editor')
    );
$$;

grant execute on function tengo_permiso(text, text) to sae_app;

alter table usuario_permiso enable row level security;

-- Cada uno ve sus propios permisos (para armar el menú); quien administra
-- ve y cambia los de toda la organización.
create policy "usuario_permiso_select" on usuario_permiso for select
  using (
    organizacion_id = mi_organizacion_id()
    and (usuario_id = mi_usuario_id() or mi_rol() = 'administrador')
  );
create policy "usuario_permiso_insert" on usuario_permiso for insert
  with check (
    organizacion_id = mi_organizacion_id()
    and mi_rol() = 'administrador'
    and exists (
      select 1 from usuario u
      where u.id = usuario_permiso.usuario_id
        and u.organizacion_id = mi_organizacion_id()
    )
  );
create policy "usuario_permiso_update" on usuario_permiso for update
  using (organizacion_id = mi_organizacion_id() and mi_rol() = 'administrador')
  with check (organizacion_id = mi_organizacion_id());
create policy "usuario_permiso_delete" on usuario_permiso for delete
  using (organizacion_id = mi_organizacion_id() and mi_rol() = 'administrador');

grant select, insert, update, delete on usuario_permiso to sae_app;

-- === Secciones nuevas ==========================================================
-- Arrancan apagadas, igual que Becas: datos personales.

alter table organizacion add column seminario_habilitado boolean not null default false;
alter table organizacion add column mails_habilitado boolean not null default false;

-- === Becas: de "toda la organización" a "quien tenga el permiso" ==============
-- estudiante es compartido: lo usan Becas y Seminario (mismo alumno, una
-- sola ficha), así que lo ve quien tenga cualquiera de los dos.

drop policy "estudiante_select" on estudiante;
drop policy "estudiante_insert" on estudiante;
drop policy "estudiante_update" on estudiante;

create policy "estudiante_select" on estudiante for select
  using (
    organizacion_id = mi_organizacion_id()
    and (tengo_permiso('becas') or tengo_permiso('seminario') or tengo_permiso('mails'))
  );
create policy "estudiante_insert" on estudiante for insert
  with check (
    organizacion_id = mi_organizacion_id()
    and (tengo_permiso('becas', 'editor') or tengo_permiso('seminario', 'editor'))
  );
create policy "estudiante_update" on estudiante for update
  using (
    organizacion_id = mi_organizacion_id()
    and (tengo_permiso('becas', 'editor') or tengo_permiso('seminario', 'editor'))
  )
  with check (organizacion_id = mi_organizacion_id());

-- Lectura: permiso de becas. Los cambios de catálogo (programas,
-- incompatibilidades, definición de entregas) siguen siendo de
-- administrador, como en la 055.

drop policy "beca_programa_select" on beca_programa;
create policy "beca_programa_select" on beca_programa for select
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas'));

drop policy "beca_incompatibilidad_select" on beca_incompatibilidad;
create policy "beca_incompatibilidad_select" on beca_incompatibilidad for select
  using (
    tengo_permiso('becas')
    and exists (
      select 1 from beca_programa p
      where p.id = beca_incompatibilidad.programa_a
        and p.organizacion_id = mi_organizacion_id()
    )
  );

drop policy "beca_entrega_select" on beca_entrega;
create policy "beca_entrega_select" on beca_entrega for select
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas'));

-- Áreas y asignaciones: leer con lector, cambiar con editor.

drop policy "beca_area_select" on beca_area;
drop policy "beca_area_insert" on beca_area;
drop policy "beca_area_update" on beca_area;
drop policy "beca_area_delete" on beca_area;

create policy "beca_area_select" on beca_area for select
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas'));
create policy "beca_area_insert" on beca_area for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('becas', 'editor'));
create policy "beca_area_update" on beca_area for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas', 'editor'))
  with check (organizacion_id = mi_organizacion_id());
create policy "beca_area_delete" on beca_area for delete
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas', 'editor'));

drop policy "beca_asignacion_select" on beca_asignacion;
drop policy "beca_asignacion_insert" on beca_asignacion;
drop policy "beca_asignacion_update" on beca_asignacion;
drop policy "beca_asignacion_delete" on beca_asignacion;

create policy "beca_asignacion_select" on beca_asignacion for select
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas'));
create policy "beca_asignacion_insert" on beca_asignacion for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('becas', 'editor'));
create policy "beca_asignacion_update" on beca_asignacion for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas', 'editor'))
  with check (organizacion_id = mi_organizacion_id());
create policy "beca_asignacion_delete" on beca_asignacion for delete
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas', 'editor'));

drop policy "beca_entrega_estado_select" on beca_entrega_estado;
drop policy "beca_entrega_estado_insert" on beca_entrega_estado;
drop policy "beca_entrega_estado_update" on beca_entrega_estado;
drop policy "beca_entrega_estado_delete" on beca_entrega_estado;

create policy "beca_entrega_estado_select" on beca_entrega_estado for select
  using (
    tengo_permiso('becas')
    and exists (
      select 1 from beca_asignacion a
      where a.id = beca_entrega_estado.asignacion_id
        and a.organizacion_id = mi_organizacion_id()
    )
  );
create policy "beca_entrega_estado_insert" on beca_entrega_estado for insert
  with check (
    tengo_permiso('becas', 'editor')
    and exists (
      select 1 from beca_asignacion a
      where a.id = beca_entrega_estado.asignacion_id
        and a.organizacion_id = mi_organizacion_id()
    )
    and exists (
      select 1 from beca_entrega e
      where e.id = beca_entrega_estado.entrega_id
        and e.organizacion_id = mi_organizacion_id()
    )
  );
create policy "beca_entrega_estado_update" on beca_entrega_estado for update
  using (
    tengo_permiso('becas', 'editor')
    and exists (
      select 1 from beca_asignacion a
      where a.id = beca_entrega_estado.asignacion_id
        and a.organizacion_id = mi_organizacion_id()
    )
  )
  with check (
    exists (
      select 1 from beca_asignacion a
      where a.id = beca_entrega_estado.asignacion_id
        and a.organizacion_id = mi_organizacion_id()
    )
  );
create policy "beca_entrega_estado_delete" on beca_entrega_estado for delete
  using (
    tengo_permiso('becas', 'editor')
    and exists (
      select 1 from beca_asignacion a
      where a.id = beca_entrega_estado.asignacion_id
        and a.organizacion_id = mi_organizacion_id()
    )
  );
