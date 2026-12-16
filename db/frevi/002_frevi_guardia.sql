-- Frevi en Supabase · 002: límites de uso, respuestas sin modelo y circuito
-- de marcas de la SAE.
--
-- - frevi_mensajes.origen: de dónde salió cada respuesta de Frevi
--   ('modelo' = Claude, 'faq' = pregunta frecuente aprobada, 'fijo' = respuesta
--   fija de un filtro, 'limite' = tope de gasto del día). motivo guarda el
--   filtro que actuó (saludo, inyeccion, fuera_de_tema, ...).
-- - frevi_bloqueos: pausas por ráfagas o por intentos de inyección.
-- - frevi_feedback: una marca por persona y por respuesta (se puede cambiar),
--   más los vínculos a la pregunta frecuente o la prueba que salió de ella.
--
-- Solo agrega columnas, tablas e índices: no borra ni cambia datos.
-- Se aplica con: npx tsx db/frevi/migrar.ts (usa FREVI_DATABASE_URL).

begin;

-- 1. Origen de cada respuesta.
alter table frevi_mensajes
  add column if not exists origen text not null default 'modelo',
  add column if not exists motivo text;
alter table frevi_mensajes drop constraint if exists frevi_mensajes_origen_check;
alter table frevi_mensajes
  add constraint frevi_mensajes_origen_check check (origen in ('modelo', 'faq', 'fijo', 'limite'));

-- Para contar rápido las preguntas de cada persona (límites).
create index if not exists frevi_conversaciones_usuario_idx
  on frevi_conversaciones (usuario_id, creado_el);
create index if not exists frevi_mensajes_motivo_idx
  on frevi_mensajes (organizacion_id, motivo, creado_el) where motivo is not null;

-- 2. Bloqueos. clave = 'usuario:<uuid>' en el chat de prueba; en el chat
--    público será un hash de la IP (nunca la IP en claro).
create table if not exists frevi_bloqueos (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  clave           text not null,
  motivo          text not null,
  hasta           timestamptz not null,
  levantado_por   uuid,
  creado_el       timestamptz not null default now()
);
create index if not exists frevi_bloqueos_clave_idx on frevi_bloqueos (organizacion_id, clave, hasta);

-- 3. Marcas del equipo.
alter table frevi_feedback
  add column if not exists faq_id uuid references frevi_faq(id) on delete set null,
  add column if not exists prueba_id uuid references frevi_pruebas(id) on delete set null,
  add column if not exists resuelto_por uuid,
  add column if not exists resuelto_el timestamptz,
  add column if not exists actualizado_el timestamptz not null default now();

alter table frevi_feedback drop constraint if exists frevi_feedback_tipo_problema_check;
alter table frevi_feedback
  add constraint frevi_feedback_tipo_problema_check check (tipo_problema in (
    'falta_dato', 'dato_viejo', 'dato_mal_cargado', 'razono_mal', 'invento',
    'no_derivo_bien', 'no_pertinente', 'muy_largo', 'tono', 'otro'));

create unique index if not exists frevi_feedback_una_por_persona
  on frevi_feedback (mensaje_id, usuario_id) where usuario_id is not null;

-- RLS forzado por organización, igual que en 001.
alter table frevi_bloqueos enable row level security;
alter table frevi_bloqueos force row level security;
grant select, insert, update, delete on frevi_bloqueos to frevi_app;
drop policy if exists frevi_bloqueos_por_organizacion on frevi_bloqueos;
create policy frevi_bloqueos_por_organizacion on frevi_bloqueos
  using (organizacion_id = frevi_org_actual())
  with check (organizacion_id = frevi_org_actual());
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on frevi_bloqueos from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on frevi_bloqueos from authenticated;
  end if;
end $$;

commit;
