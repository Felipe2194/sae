-- Módulo "Seminario de Ingreso". Reemplaza el Excel compartido donde todo
-- el equipo y los profes escribían a la vez y se pisaban o borraban datos.
--
-- Decisiones de diseño:
-- - El ingresante es un `estudiante` (055), el mismo de Becas: una sola
--   ficha por DNI. Lo propio del seminario va en seminario_inscripcion.
-- - Una edición por año (o por cohorte): sus materias se comparten, pero
--   comisiones, evaluaciones y la regla de aprobación son de la edición.
-- - La regla de aprobación es un JSON en la edición (nota mínima, cómo se
--   combinan los parciales, qué hace el recuperatorio) y la condición se
--   CALCULA en la app (lib/seminario/regla.ts), no se guarda: si se corrige
--   una nota o la regla, la condición se actualiza sola.
-- - Los profes son usuarios de la organización asignados a una comisión y
--   materia (seminario_docente). No necesitan permiso del módulo: ven y
--   cargan solo lo suyo. Quien tiene el permiso "seminario" ve todo.
-- - Nada se borra: las inscripciones se anulan (anulada_en) y cada cambio
--   de nota queda en seminario_nota_historial (trigger: no se puede
--   saltear desde la app). sae_app no tiene DELETE en estas tablas.

-- === catálogo =================================================================

create table seminario_edicion (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizacion (id),
  nombre text not null,
  anio integer not null check (anio between 2000 and 2100),
  -- Regla de aprobación (ver lib/seminario/regla.ts). Valores por defecto
  -- hasta que se defina la real.
  regla jsonb not null default '{"nota_minima": 6, "combinacion": "todos", "recuperatorio": "reemplaza"}',
  activa boolean not null default true,
  creada_en timestamptz not null default now(),
  unique (organizacion_id, nombre)
);

create table seminario_materia (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizacion (id),
  nombre text not null,
  orden integer not null default 0,
  activa boolean not null default true,
  unique (organizacion_id, nombre)
);

create table seminario_tipo (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizacion (id),
  nombre text not null,
  activo boolean not null default true,
  unique (organizacion_id, nombre)
);

create table seminario_comision (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizacion (id),
  edicion_id uuid not null references seminario_edicion (id),
  nombre text not null,
  unique (edicion_id, nombre)
);

-- Profe de una materia en una comisión.
create table seminario_docente (
  comision_id uuid not null references seminario_comision (id),
  materia_id uuid not null references seminario_materia (id),
  usuario_id uuid not null references usuario (id),
  primary key (comision_id, materia_id, usuario_id)
);

create index seminario_docente_usuario_idx on seminario_docente (usuario_id);

-- Parcial 1, Parcial 2, Recuperatorio… de una materia en una edición. Un
-- recuperatorio dice qué parcial recupera.
create table seminario_evaluacion (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizacion (id),
  edicion_id uuid not null references seminario_edicion (id),
  materia_id uuid not null references seminario_materia (id),
  nombre text not null,
  tipo text not null default 'parcial' check (tipo in ('parcial', 'recuperatorio')),
  recupera_id uuid references seminario_evaluacion (id),
  orden integer not null default 0,
  unique (edicion_id, materia_id, nombre),
  check ((tipo = 'recuperatorio') = (recupera_id is not null))
);

-- === inscripciones ============================================================

create table seminario_inscripcion (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizacion (id),
  edicion_id uuid not null references seminario_edicion (id),
  estudiante_id uuid not null references estudiante (id),
  tipo_id uuid references seminario_tipo (id),
  comision_id uuid references seminario_comision (id),
  estado text not null default 'inscripto'
    check (estado in ('preinscripto', 'inscripto', 'baja')),
  cursando boolean not null default true,
  autogestion_creada boolean not null default false,
  autogestion_fecha date,
  autogestion_usuario text,
  observaciones text,
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now(),
  actualizada_por uuid references usuario (id) on delete set null,
  -- "Borrar" = anular: la fila queda, con quién y cuándo.
  anulada_en timestamptz,
  anulada_por uuid references usuario (id) on delete set null,
  unique (edicion_id, estudiante_id)
);

create index seminario_inscripcion_comision_idx on seminario_inscripcion (comision_id);
create index seminario_inscripcion_estudiante_idx on seminario_inscripcion (estudiante_id);

create table seminario_nota (
  inscripcion_id uuid not null references seminario_inscripcion (id),
  evaluacion_id uuid not null references seminario_evaluacion (id),
  valor numeric(4, 2) check (valor is null or (valor >= 0 and valor <= 10)),
  ausente boolean not null default false,
  cargada_por uuid references usuario (id) on delete set null,
  cargada_en timestamptz not null default now(),
  primary key (inscripcion_id, evaluacion_id),
  check (not (ausente and valor is not null))
);

create index seminario_nota_evaluacion_idx on seminario_nota (evaluacion_id);

create table seminario_nota_historial (
  id bigint generated always as identity primary key,
  inscripcion_id uuid not null references seminario_inscripcion (id),
  evaluacion_id uuid not null references seminario_evaluacion (id),
  valor_anterior numeric(4, 2),
  ausente_anterior boolean,
  valor_nuevo numeric(4, 2),
  ausente_nuevo boolean not null,
  usuario_id uuid references usuario (id) on delete set null,
  cambiado_en timestamptz not null default now()
);

create index seminario_nota_historial_insc_idx on seminario_nota_historial (inscripcion_id, cambiado_en desc);

create or replace function registrar_cambio_nota() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE'
     and new.valor is not distinct from old.valor
     and new.ausente = old.ausente then
    return new;
  end if;
  insert into seminario_nota_historial
    (inscripcion_id, evaluacion_id, valor_anterior, ausente_anterior, valor_nuevo, ausente_nuevo, usuario_id)
  values (
    new.inscripcion_id, new.evaluacion_id,
    case when tg_op = 'UPDATE' then old.valor end,
    case when tg_op = 'UPDATE' then old.ausente end,
    new.valor, new.ausente, mi_usuario_id()
  );
  return new;
end;
$$;

create trigger seminario_nota_historial_trg
  after insert or update on seminario_nota
  for each row execute function registrar_cambio_nota();


-- === funciones de acceso ======================================================
-- security definer: las usan las políticas sin pasar por el RLS de las
-- tablas que consultan (evita recursión y es más rápido).

-- ¿Es profe de alguna comisión de una edición activa?
create or replace function soy_docente_seminario() returns boolean
stable language sql security definer set search_path = public as $$
  select exists (
    select 1 from seminario_docente d
    join seminario_comision c on c.id = d.comision_id
    join seminario_edicion e on e.id = c.edicion_id
    where d.usuario_id = mi_usuario_id() and e.activa
      and c.organizacion_id = mi_organizacion_id()
  );
$$;

-- Ve el módulo: permiso (lector/editor/administrador) o profe.
create or replace function veo_seminario() returns boolean
stable language sql security definer set search_path = public as $$
  select tengo_permiso('seminario') or soy_docente_seminario();
$$;

create or replace function docente_de_comision(p_comision uuid) returns boolean
stable language sql security definer set search_path = public as $$
  select exists (
    select 1 from seminario_docente d
    where d.comision_id = p_comision and d.usuario_id = mi_usuario_id()
  );
$$;

-- Puede cargar la nota de esta inscripción en esta evaluación: editor del
-- módulo, o profe de la comisión del alumno en la materia de la evaluación.
create or replace function puedo_cargar_nota(p_inscripcion uuid, p_evaluacion uuid) returns boolean
stable language sql security definer set search_path = public as $$
  select tengo_permiso('seminario', 'editor') or exists (
    select 1
    from seminario_inscripcion i
    join seminario_evaluacion ev on ev.id = p_evaluacion and ev.edicion_id = i.edicion_id
    join seminario_docente d on d.comision_id = i.comision_id and d.materia_id = ev.materia_id
    where i.id = p_inscripcion and i.anulada_en is null
      and d.usuario_id = mi_usuario_id()
      and i.organizacion_id = mi_organizacion_id()
  );
$$;

-- El profe ve los datos de los alumnos de sus comisiones (para la grilla).
create or replace function docente_ve_estudiante(p_estudiante uuid) returns boolean
stable language sql security definer set search_path = public as $$
  select exists (
    select 1 from seminario_inscripcion i
    join seminario_docente d on d.comision_id = i.comision_id
    where i.estudiante_id = p_estudiante and d.usuario_id = mi_usuario_id()
      and i.anulada_en is null
  );
$$;

grant execute on function soy_docente_seminario(), veo_seminario(), docente_de_comision(uuid),
  puedo_cargar_nota(uuid, uuid), docente_ve_estudiante(uuid) to sae_app;

-- estudiante (061): sumar a los profes, solo lectura y solo sus alumnos.
drop policy "estudiante_select" on estudiante;
create policy "estudiante_select" on estudiante for select
  using (
    organizacion_id = mi_organizacion_id()
    and (
      tengo_permiso('becas') or tengo_permiso('seminario') or tengo_permiso('mails')
      or docente_ve_estudiante(id)
    )
  );

-- === RLS ======================================================================

alter table seminario_edicion enable row level security;
alter table seminario_materia enable row level security;
alter table seminario_tipo enable row level security;
alter table seminario_comision enable row level security;
alter table seminario_docente enable row level security;
alter table seminario_evaluacion enable row level security;
alter table seminario_inscripcion enable row level security;
alter table seminario_nota enable row level security;
alter table seminario_nota_historial enable row level security;

-- Catálogo: lo ve quien ve el módulo; lo arma un editor.
create policy "seminario_edicion_select" on seminario_edicion for select
  using (organizacion_id = mi_organizacion_id() and veo_seminario());
create policy "seminario_edicion_insert" on seminario_edicion for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'));
create policy "seminario_edicion_update" on seminario_edicion for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'))
  with check (organizacion_id = mi_organizacion_id());

create policy "seminario_materia_select" on seminario_materia for select
  using (organizacion_id = mi_organizacion_id() and veo_seminario());
create policy "seminario_materia_insert" on seminario_materia for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'));
create policy "seminario_materia_update" on seminario_materia for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'))
  with check (organizacion_id = mi_organizacion_id());

create policy "seminario_tipo_select" on seminario_tipo for select
  using (organizacion_id = mi_organizacion_id() and veo_seminario());
create policy "seminario_tipo_insert" on seminario_tipo for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'));
create policy "seminario_tipo_update" on seminario_tipo for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'))
  with check (organizacion_id = mi_organizacion_id());

create policy "seminario_comision_select" on seminario_comision for select
  using (organizacion_id = mi_organizacion_id() and veo_seminario());
create policy "seminario_comision_insert" on seminario_comision for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'));
create policy "seminario_comision_update" on seminario_comision for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'))
  with check (organizacion_id = mi_organizacion_id());

create policy "seminario_evaluacion_select" on seminario_evaluacion for select
  using (organizacion_id = mi_organizacion_id() and veo_seminario());
create policy "seminario_evaluacion_insert" on seminario_evaluacion for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'));
create policy "seminario_evaluacion_update" on seminario_evaluacion for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'))
  with check (organizacion_id = mi_organizacion_id());

-- Docentes: asignar/quitar es de editor (sí se borra: es configuración,
-- no un dato del alumno).
create policy "seminario_docente_select" on seminario_docente for select
  using (
    exists (
      select 1 from seminario_comision c
      where c.id = seminario_docente.comision_id and c.organizacion_id = mi_organizacion_id()
    )
    and (tengo_permiso('seminario') or usuario_id = mi_usuario_id())
  );
create policy "seminario_docente_insert" on seminario_docente for insert
  with check (
    tengo_permiso('seminario', 'editor')
    and exists (
      select 1 from seminario_comision c
      where c.id = seminario_docente.comision_id and c.organizacion_id = mi_organizacion_id()
    )
    and exists (
      select 1 from usuario u
      where u.id = seminario_docente.usuario_id and u.organizacion_id = mi_organizacion_id()
    )
  );
create policy "seminario_docente_delete" on seminario_docente for delete
  using (
    tengo_permiso('seminario', 'editor')
    and exists (
      select 1 from seminario_comision c
      where c.id = seminario_docente.comision_id and c.organizacion_id = mi_organizacion_id()
    )
  );

-- Inscripciones: el módulo ve todas; el profe, las de sus comisiones.
create policy "seminario_inscripcion_select" on seminario_inscripcion for select
  using (
    organizacion_id = mi_organizacion_id()
    and (tengo_permiso('seminario') or docente_de_comision(comision_id))
  );
create policy "seminario_inscripcion_insert" on seminario_inscripcion for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'));
create policy "seminario_inscripcion_update" on seminario_inscripcion for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('seminario', 'editor'))
  with check (organizacion_id = mi_organizacion_id());

-- Notas: las ve quien ve la inscripción; las carga el profe de esa
-- comisión y materia (o un editor).
create policy "seminario_nota_select" on seminario_nota for select
  using (
    exists (
      select 1 from seminario_inscripcion i
      where i.id = seminario_nota.inscripcion_id and i.organizacion_id = mi_organizacion_id()
        and (tengo_permiso('seminario') or docente_de_comision(i.comision_id))
    )
  );
create policy "seminario_nota_insert" on seminario_nota for insert
  with check (puedo_cargar_nota(inscripcion_id, evaluacion_id));
create policy "seminario_nota_update" on seminario_nota for update
  using (puedo_cargar_nota(inscripcion_id, evaluacion_id))
  with check (puedo_cargar_nota(inscripcion_id, evaluacion_id));

create policy "seminario_nota_historial_select" on seminario_nota_historial for select
  using (
    exists (
      select 1 from seminario_inscripcion i
      where i.id = seminario_nota_historial.inscripcion_id and i.organizacion_id = mi_organizacion_id()
        and (tengo_permiso('seminario') or docente_de_comision(i.comision_id))
    )
  );

-- Sin DELETE: nada de esto se borra desde la app. El historial lo escribe
-- solo el trigger.
grant select, insert, update on seminario_edicion, seminario_materia, seminario_tipo,
  seminario_comision, seminario_evaluacion, seminario_inscripcion, seminario_nota to sae_app;
grant select, insert, delete on seminario_docente to sae_app;
grant select on seminario_nota_historial to sae_app;
