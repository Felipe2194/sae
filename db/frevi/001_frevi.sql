-- Frevi en Supabase · 001: base de conocimiento, chat y pruebas.
--
-- Por qué en Supabase y no en Neon: el chat (y más adelante el público, para
-- estudiantes) consulta y escribe en cada pregunta. En Neon eso mantenía la
-- base despierta y consumía horas de cómputo del plan; acá queda separado.
-- En Neon (061/062) quedan solo frevi_habilitado y frevi_roles, que van con
-- la sesión y los permisos de SAE.
--
-- Sin claves foráneas a usuario ni organizacion: esas tablas viven en Neon.
-- organizacion_id y los *_por / usuario_id son los uuid de SAE.
--
-- Acceso: solo desde el servidor de SAE. Cada transacción baja al rol
-- frevi_app (como sae_app en Neon) y fija app.organizacion_id
-- (lib/frevi/db-frevi.ts). frevi_app no tiene BYPASSRLS —el usuario postgres
-- de Supabase sí—, así que las políticas filtran siempre por organización.
-- Los roles anon / authenticated de la API de Supabase no tienen permisos
-- sobre estas tablas: no leen nada aunque alguien tenga la clave pública.
--
-- Se aplica con: npx tsx db/frevi/migrar.ts (usa FREVI_DATABASE_URL).

begin;

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'frevi_app') then
    create role frevi_app nologin nobypassrls;
  end if;
end $$;
grant frevi_app to current_user;
grant usage on schema public to frevi_app;

create or replace function frevi_org_actual() returns uuid
language sql stable as $$
  select nullif(current_setting('app.organizacion_id', true), '')::uuid
$$;
alter function frevi_org_actual() set search_path = public;

-- 4. Base de conocimiento.
create table if not exists frevi_documentos (
  id                   uuid primary key default gen_random_uuid(),
  organizacion_id      uuid not null,
  slug                 text not null,
  titulo               text not null,
  tema                 text not null,
  estado               text not null default 'borrador'
                       check (estado in ('borrador', 'revisado', 'vencido')),
  vigente_hasta        date,
  version_publicada_id uuid,
  creado_el            timestamptz not null default now(),
  actualizado_el       timestamptz not null default now(),
  unique (organizacion_id, slug)
);

create table if not exists frevi_documento_versiones (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  documento_id    uuid not null references frevi_documentos(id) on delete cascade,
  numero          integer not null,
  contenido_md    text not null,
  fuentes         text[] not null default '{}',
  relevado_el     date,
  autor_id        uuid,
  estado          text not null default 'propuesta'
                  check (estado in ('propuesta', 'aprobada', 'rechazada')),
  aprobado_por    uuid,
  aprobado_el     timestamptz,
  nota            text,
  creado_el       timestamptz not null default now(),
  unique (documento_id, numero)
);

alter table frevi_documentos
  drop constraint if exists frevi_documentos_version_publicada_fk,
  add constraint frevi_documentos_version_publicada_fk
  foreign key (version_publicada_id) references frevi_documento_versiones(id) on delete set null;

-- Sin Supabase Storage: el adjunto es un link (Drive de la SAE, sitio oficial, etc.).
create table if not exists frevi_adjuntos (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  documento_id    uuid not null references frevi_documentos(id) on delete cascade,
  url             text not null,
  descripcion     text,
  creado_el       timestamptz not null default now()
);

create table if not exists frevi_faq (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  tema            text not null,
  pregunta        text not null,
  variantes       text[] not null default '{}',
  respuesta_md    text,
  fuente          text,
  pendiente       text,
  documento_id    uuid references frevi_documentos(id) on delete set null,
  estado          text not null default 'borrador'
                  check (estado in ('borrador', 'pendiente', 'aprobada', 'archivada')),
  aprobado_por    uuid,
  aprobado_el     timestamptz,
  creado_el       timestamptz not null default now(),
  actualizado_el  timestamptz not null default now(),
  unique (organizacion_id, tema, pregunta)
);

create table if not exists frevi_instrucciones (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  version         integer not null,
  contenido       text not null,
  estado          text not null default 'propuesta'
                  check (estado in ('propuesta', 'aprobada', 'rechazada')),
  autor_id        uuid,
  aprobado_por    uuid,
  aprobado_el     timestamptz,
  creado_el       timestamptz not null default now(),
  unique (organizacion_id, version)
);

-- 5. Publicaciones: copia fija de lo que lee el chat. El texto exacto queda
--    guardado (base_md + instrucciones) para que el caché del modelo sea estable
--    y se pueda volver a una versión anterior.
create table if not exists frevi_publicaciones (
  id                uuid primary key default gen_random_uuid(),
  organizacion_id   uuid not null,
  numero            integer not null,
  instrucciones_id  uuid not null references frevi_instrucciones(id),
  instrucciones     text not null,
  base_md           text not null,
  publicado_por     uuid,
  publicado_el      timestamptz not null default now(),
  resultado_pruebas jsonb,
  nota              text,
  unique (organizacion_id, numero)
);

create table if not exists frevi_publicacion_items (
  publicacion_id       uuid not null references frevi_publicaciones(id) on delete cascade,
  organizacion_id      uuid not null,
  documento_version_id uuid references frevi_documento_versiones(id),
  faq_id               uuid references frevi_faq(id),
  check ((documento_version_id is null) <> (faq_id is null))
);

-- 6. Conversaciones y mensajes (con tokens y costo).
create table if not exists frevi_conversaciones (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  canal           text not null check (canal in ('prueba', 'publico')),
  modo            text not null default 'publicada' check (modo in ('publicada', 'borrador')),
  usuario_id      uuid,
  publicacion_id  uuid references frevi_publicaciones(id) on delete set null,
  creado_el       timestamptz not null default now(),
  -- En el canal público no se guarda quién preguntó y solo se usa lo publicado.
  check (canal = 'prueba' or (usuario_id is null and modo = 'publicada'))
);

create table if not exists frevi_mensajes (
  id                     uuid primary key default gen_random_uuid(),
  organizacion_id        uuid not null,
  conversacion_id        uuid not null references frevi_conversaciones(id) on delete cascade,
  rol                    text not null check (rol in ('estudiante', 'frevi')),
  contenido              text not null,
  modelo                 text,
  stop_reason            text,
  tokens_entrada         integer,
  tokens_cache_escritura integer,
  tokens_cache_lectura   integer,
  tokens_salida          integer,
  costo_usd              numeric(12, 6),
  creado_el              timestamptz not null default now()
);
create index if not exists frevi_mensajes_conversacion_idx
  on frevi_mensajes (conversacion_id, creado_el);
create index if not exists frevi_mensajes_org_fecha_idx
  on frevi_mensajes (organizacion_id, creado_el);

-- 7. Bandeja de revisión.
create table if not exists frevi_feedback (
  id                      uuid primary key default gen_random_uuid(),
  organizacion_id         uuid not null,
  mensaje_id              uuid not null references frevi_mensajes(id) on delete cascade,
  usuario_id              uuid,
  resultado               text not null check (resultado in ('correcta', 'parcial', 'incorrecta')),
  tipo_problema           text check (tipo_problema in (
                            'falta_dato', 'dato_viejo', 'dato_mal_cargado', 'razono_mal',
                            'invento', 'no_derivo_bien', 'tono', 'otro')),
  respuesta_correcta      text,
  fuente                  text,
  documento_id            uuid references frevi_documentos(id) on delete set null,
  estado                  text not null default 'pendiente'
                          check (estado in ('pendiente', 'en_curso', 'resuelta', 'descartada')),
  asignado_a              uuid,
  resuelto_en_publicacion uuid references frevi_publicaciones(id) on delete set null,
  creado_el               timestamptz not null default now()
);
create index if not exists frevi_feedback_estado_idx on frevi_feedback (organizacion_id, estado);

-- 8. Set de pruebas y corridas.
create table if not exists frevi_pruebas (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  codigo          text not null,
  tema            text not null,
  pregunta        text not null,
  debe_decir      text not null,
  no_debe         text not null default '',
  activa          boolean not null default true,
  unique (organizacion_id, codigo)
);

create table if not exists frevi_corridas (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  publicacion_id  uuid references frevi_publicaciones(id) on delete set null,
  modo            text not null check (modo in ('publicada', 'borrador')),
  ejecutado_por   uuid,
  resumen         jsonb,
  creado_el       timestamptz not null default now()
);

create table if not exists frevi_resultados (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  corrida_id      uuid not null references frevi_corridas(id) on delete cascade,
  prueba_id       uuid not null references frevi_pruebas(id) on delete cascade,
  respuesta       text not null,
  veredicto       text not null check (veredicto in ('pasa', 'falla', 'revisar')),
  nota            text,
  costo_usd       numeric(12, 6)
);

-- RLS forzado por organización.
do $$
declare t text;
begin
  foreach t in array array[
    'frevi_documentos', 'frevi_documento_versiones', 'frevi_adjuntos',
    'frevi_faq', 'frevi_instrucciones', 'frevi_publicaciones', 'frevi_publicacion_items',
    'frevi_conversaciones', 'frevi_mensajes', 'frevi_feedback', 'frevi_pruebas',
    'frevi_corridas', 'frevi_resultados'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('grant select, insert, update, delete on %I to frevi_app', t);
    execute format('drop policy if exists %I on %I', t || '_por_organizacion', t);
    execute format(
      'create policy %I on %I using (organizacion_id = frevi_org_actual()) '
      'with check (organizacion_id = frevi_org_actual())',
      t || '_por_organizacion', t);
    -- La API de Supabase (PostgREST) no tiene nada que hacer con estas tablas.
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on %I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on %I from authenticated', t);
    end if;
  end loop;
end $$;

-- Privacidad: los mensajes del canal público se borran a los 90 días, salvo
-- los marcados para revisión. Programarlo cuando exista el chat público.
create or replace function frevi_borrar_mensajes_publicos_viejos(dias integer default 90)
returns integer language plpgsql as $$
declare borrados integer;
begin
  delete from frevi_mensajes m
  using frevi_conversaciones c
  where m.conversacion_id = c.id
    and c.canal = 'publico'
    and m.creado_el < now() - make_interval(days => dias)
    and not exists (select 1 from frevi_feedback f where f.mensaje_id = m.id);
  get diagnostics borrados = row_count;
  return borrados;
end $$;
alter function frevi_borrar_mensajes_publicos_viejos(integer) set search_path = public;
revoke execute on function frevi_borrar_mensajes_publicos_viejos(integer) from public;

commit;
