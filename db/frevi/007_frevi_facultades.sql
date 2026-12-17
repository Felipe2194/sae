-- Frevi en Supabase · 007: varias facultades.
--
-- Hoy Frevi atiende solo a la UTN FRVM, pero la estructura queda lista para
-- que otra facultad lo use con sus propios datos sin rehacer nada:
--
-- 1. frevi_facultades: cada facultad con su código ('frvm'), nombre, siglas y
--    alias. Los alias son el índice con que se reconoce a la facultad en el
--    texto de una resolución de rectorado ("Villa María", "FRVM", ...).
-- 2. frevi_organizaciones: a qué facultad pertenece cada organización de SAE.
--    La organización sigue siendo la que separa los datos (RLS de 001); la
--    facultad es el nivel de arriba.
-- 3. Columna facultad en TODAS las tablas de Frevi. La pone un trigger según
--    la organización: no se puede escribir a mano ni falsear. Las filas que
--    ya existen quedan en 'frvm'.
-- 4. Emisor y alcance en documentos y preguntas frecuentes: quién emite el
--    dato (la facultad o rectorado) y a quién aplica. Una resolución de
--    rectorado con alcance vacío aplica a todas las facultades; con alcance
--    {frvm} solo a la FRVM. Lo de una facultad aplica solo a ella.
-- 5. frevi_fuentes: registro de cada documento que entra por un módulo de
--    carga (digesto de rectorado, resoluciones de la facultad, Drive,
--    Instagram, mails, web, carga a mano), con su emisor y alcance.
-- 6. frevi_facultad_perfil: el perfil fijo de cada facultad (secretarías,
--    horarios, contactos, deportes...). Solo lo ve y lo cambia la facultad
--    dueña. La forma de los datos está en lib/frevi/perfil.ts.
-- 7. Lo compartido de rectorado: frevi_compartido_faq() y
--    frevi_compartido_documentos() devuelven solo lo APROBADO de rectorado
--    que aplica a la facultad de quien pregunta, venga de la organización que
--    venga. No se abre el RLS de las tablas: las pantallas de edición siguen
--    viendo solo lo propio, y nadie aprueba ni cambia lo de otra facultad.
--
-- Solo agrega tablas, columnas, índices, triggers y funciones: no borra ni
-- cambia datos (salvo completar facultad = 'frvm' en lo existente).
-- Se aplica con: npx tsx db/frevi/migrar.ts (usa FREVI_DATABASE_URL).

begin;

-- 1. Facultades.
create table if not exists frevi_facultades (
  codigo     text primary key
             check (codigo ~ '^[a-z][a-z0-9]{1,11}$' and codigo <> 'rectorado'),
  nombre     text not null,
  siglas     text not null,
  alias      text[] not null default '{}',
  activa     boolean not null default true,
  creado_el  timestamptz not null default now()
);

insert into frevi_facultades (codigo, nombre, siglas, alias)
values ('frvm', 'Facultad Regional Villa María', 'UTN FRVM',
        array['Villa María', 'Villa Maria', 'FRVM', 'Regional Villa María', 'Regional Villa Maria'])
on conflict (codigo) do nothing;

-- 2. Organización → facultad.
create table if not exists frevi_organizaciones (
  organizacion_id uuid primary key,
  facultad        text not null references frevi_facultades(codigo),
  creado_el       timestamptz not null default now()
);

insert into frevi_organizaciones (organizacion_id, facultad)
select distinct organizacion_id, 'frvm' from (
  select organizacion_id from frevi_documentos
  union select organizacion_id from frevi_faq
  union select organizacion_id from frevi_instrucciones
  union select organizacion_id from frevi_publicaciones
  union select organizacion_id from frevi_conversaciones
) existentes
on conflict (organizacion_id) do nothing;

-- Facultad de una organización. Una organización que todavía no está anotada
-- queda en la FRVM, que hoy es la única. Para sumar una facultad nueva se la
-- anota antes de cargar nada (scripts/frevi-facultad.ts).
create or replace function frevi_facultad_de(org uuid) returns text
language sql stable security definer as $$
  select coalesce((select facultad from frevi_organizaciones where organizacion_id = org), 'frvm')
$$;
alter function frevi_facultad_de(uuid) set search_path = public;

create or replace function frevi_facultad_actual() returns text
language sql stable as $$
  select case when frevi_org_actual() is null then null else frevi_facultad_de(frevi_org_actual()) end
$$;
alter function frevi_facultad_actual() set search_path = public;

-- 3. Columna facultad en todas las tablas, fijada por la organización.
create or replace function frevi_fijar_facultad() returns trigger
language plpgsql security definer as $$
begin
  new.facultad := frevi_facultad_de(new.organizacion_id);
  return new;
end $$;
alter function frevi_fijar_facultad() set search_path = public;

do $$
declare t text;
begin
  foreach t in array array[
    'frevi_documentos', 'frevi_documento_versiones', 'frevi_adjuntos', 'frevi_faq',
    'frevi_instrucciones', 'frevi_publicaciones', 'frevi_publicacion_items',
    'frevi_conversaciones', 'frevi_mensajes', 'frevi_feedback', 'frevi_pruebas',
    'frevi_corridas', 'frevi_resultados', 'frevi_bloqueos', 'frevi_senales'
  ] loop
    execute format(
      'alter table %I add column if not exists facultad text not null default %L references frevi_facultades(codigo)',
      t, 'frvm');
    execute format('create index if not exists %I on %I (facultad)', t || '_facultad_idx', t);
    execute format('drop trigger if exists %I on %I', t || '_facultad', t);
    execute format(
      'create trigger %I before insert or update of organizacion_id, facultad on %I '
      'for each row execute function frevi_fijar_facultad()',
      t || '_facultad', t);
  end loop;
end $$;

-- 5. Registro de fuentes (antes que el punto 4, que la referencia).
create table if not exists frevi_fuentes (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  facultad        text not null default 'frvm' references frevi_facultades(codigo),
  modulo          text not null check (modulo in (
                    'digesto_rectorado', 'resoluciones_facultad', 'drive',
                    'instagram', 'mail', 'web', 'manual')),
  emisor          text not null default 'facultad' check (emisor in ('facultad', 'rectorado')),
  alcance         text[] not null default '{}',
  -- Identificador estable dentro del módulo: número de resolución, id del
  -- archivo de Drive, dirección de la página. Evita cargar dos veces lo mismo.
  referencia      text not null,
  titulo          text not null,
  fecha           date,
  url             text,
  -- Texto que trajo el módulo (si lo trae), para armar el borrador.
  contenido       text,
  hash            text,
  estado          text not null default 'nueva'
                  check (estado in ('nueva', 'en_borrador', 'descartada')),
  creado_el       timestamptz not null default now(),
  unique (organizacion_id, modulo, referencia),
  check (emisor = 'rectorado' or alcance = '{}')
);
create index if not exists frevi_fuentes_estado_idx on frevi_fuentes (organizacion_id, estado, fecha desc);
create index if not exists frevi_fuentes_alcance_idx on frevi_fuentes using gin (alcance);
drop trigger if exists frevi_fuentes_facultad on frevi_fuentes;
create trigger frevi_fuentes_facultad before insert or update of organizacion_id, facultad on frevi_fuentes
  for each row execute function frevi_fijar_facultad();

-- 4. Emisor y alcance en lo que lee el chat.
alter table frevi_documentos
  add column if not exists emisor text not null default 'facultad' check (emisor in ('facultad', 'rectorado')),
  add column if not exists alcance text[] not null default '{}',
  add column if not exists fuente_id uuid references frevi_fuentes(id) on delete set null;
alter table frevi_faq
  add column if not exists emisor text not null default 'facultad' check (emisor in ('facultad', 'rectorado')),
  add column if not exists alcance text[] not null default '{}',
  add column if not exists fuente_id uuid references frevi_fuentes(id) on delete set null;

alter table frevi_documentos drop constraint if exists frevi_documentos_alcance_check;
alter table frevi_documentos add constraint frevi_documentos_alcance_check check (emisor = 'rectorado' or alcance = '{}');
alter table frevi_faq drop constraint if exists frevi_faq_alcance_check;
alter table frevi_faq add constraint frevi_faq_alcance_check check (emisor = 'rectorado' or alcance = '{}');

create index if not exists frevi_documentos_alcance_idx on frevi_documentos using gin (alcance) where emisor = 'rectorado';
create index if not exists frevi_faq_alcance_idx on frevi_faq using gin (alcance) where emisor = 'rectorado';

-- El alcance solo puede nombrar facultades que existen.
create or replace function frevi_validar_alcance() returns trigger
language plpgsql security definer as $$
declare desconocida text;
begin
  select a into desconocida from unnest(new.alcance) a
  where not exists (select 1 from frevi_facultades f where f.codigo = a)
  limit 1;
  if desconocida is not null then
    raise exception 'Facultad desconocida en el alcance: %', desconocida;
  end if;
  return new;
end $$;
alter function frevi_validar_alcance() set search_path = public;

do $$
declare t text;
begin
  foreach t in array array['frevi_documentos', 'frevi_faq', 'frevi_fuentes'] loop
    execute format('drop trigger if exists %I on %I', t || '_alcance', t);
    execute format(
      'create trigger %I before insert or update of alcance on %I '
      'for each row execute function frevi_validar_alcance()', t || '_alcance', t);
  end loop;
end $$;

-- 6. Perfil fijo de cada facultad. datos sigue la forma de lib/frevi/perfil.ts;
--    lo que falta se completa con lib/frevi/facultades/<codigo>.ts.
create table if not exists frevi_facultad_perfil (
  facultad        text primary key references frevi_facultades(codigo),
  datos           jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  actualizado_por uuid,
  actualizado_el  timestamptz not null default now()
);
insert into frevi_facultad_perfil (facultad) values ('frvm') on conflict (facultad) do nothing;

-- Tablas nuevas: RLS forzado. Fuentes por organización (como 001); perfil por
-- facultad; facultades y organizaciones solo de lectura para la app.
alter table frevi_fuentes enable row level security;
alter table frevi_fuentes force row level security;
grant select, insert, update, delete on frevi_fuentes to frevi_app;
drop policy if exists frevi_fuentes_por_organizacion on frevi_fuentes;
create policy frevi_fuentes_por_organizacion on frevi_fuentes
  using (organizacion_id = frevi_org_actual())
  with check (organizacion_id = frevi_org_actual());

alter table frevi_facultad_perfil enable row level security;
alter table frevi_facultad_perfil force row level security;
grant select, insert, update on frevi_facultad_perfil to frevi_app;
drop policy if exists frevi_facultad_perfil_propia on frevi_facultad_perfil;
create policy frevi_facultad_perfil_propia on frevi_facultad_perfil
  using (facultad = frevi_facultad_actual())
  with check (facultad = frevi_facultad_actual());

alter table frevi_facultades enable row level security;
alter table frevi_facultades force row level security;
grant select on frevi_facultades to frevi_app;
drop policy if exists frevi_facultades_lectura on frevi_facultades;
create policy frevi_facultades_lectura on frevi_facultades for select using (true);

alter table frevi_organizaciones enable row level security;
alter table frevi_organizaciones force row level security;
grant select on frevi_organizaciones to frevi_app;
drop policy if exists frevi_organizaciones_propia on frevi_organizaciones;
create policy frevi_organizaciones_propia on frevi_organizaciones for select
  using (organizacion_id = frevi_org_actual());

-- 7. Lo compartido de rectorado: solo lo aprobado y que aplica a mi facultad,
--    de OTRAS organizaciones (lo propio ya lo ve el RLS normal). Sin
--    organización fijada no devuelve nada.
create or replace function frevi_compartido_faq()
returns table (
  id uuid, tema text, pregunta text, variantes text[], respuesta_md text, fuente text,
  pendiente text, estado text, emisor text, alcance text[], facultad text)
language sql stable security definer as $$
  select f.id, f.tema, f.pregunta, f.variantes, f.respuesta_md, f.fuente,
         f.pendiente, f.estado, f.emisor, f.alcance, f.facultad
  from frevi_faq f
  where frevi_org_actual() is not null
    and f.organizacion_id <> frevi_org_actual()
    and f.emisor = 'rectorado'
    and f.estado = 'aprobada'
    and (f.alcance = '{}' or frevi_facultad_actual() = any (f.alcance))
$$;
alter function frevi_compartido_faq() set search_path = public;

create or replace function frevi_compartido_documentos()
returns table (
  documento_id uuid, version_id uuid, slug text, titulo text, estado text,
  contenido_md text, emisor text, alcance text[], facultad text)
language sql stable security definer as $$
  select distinct on (d.id) d.id, v.id, d.slug, d.titulo, d.estado,
         v.contenido_md, d.emisor, d.alcance, d.facultad
  from frevi_documentos d
  join frevi_documento_versiones v on v.documento_id = d.id
  where frevi_org_actual() is not null
    and d.organizacion_id <> frevi_org_actual()
    and d.emisor = 'rectorado'
    and v.estado = 'aprobada'
    and (d.alcance = '{}' or frevi_facultad_actual() = any (d.alcance))
  order by d.id, v.numero desc
$$;
alter function frevi_compartido_documentos() set search_path = public;

revoke all on function frevi_compartido_faq() from public;
revoke all on function frevi_compartido_documentos() from public;
revoke all on function frevi_facultad_de(uuid) from public;
grant execute on function frevi_compartido_faq() to frevi_app;
grant execute on function frevi_compartido_documentos() to frevi_app;
grant execute on function frevi_facultad_de(uuid) to frevi_app;
grant execute on function frevi_facultad_actual() to frevi_app;

-- La API de Supabase (PostgREST) no tiene nada que hacer con nada de esto.
do $$
declare t text;
begin
  foreach t in array array['frevi_facultades', 'frevi_organizaciones', 'frevi_fuentes', 'frevi_facultad_perfil'] loop
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on %I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on %I from authenticated', t);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function frevi_compartido_faq() from anon;
    revoke all on function frevi_compartido_documentos() from anon;
    revoke all on function frevi_facultad_de(uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function frevi_compartido_faq() from authenticated;
    revoke all on function frevi_compartido_documentos() from authenticated;
    revoke all on function frevi_facultad_de(uuid) from authenticated;
  end if;
end $$;

commit;
