-- Frevi en Supabase · 008: respuestas guardadas, tiempos y límites por red.
--
-- Para que Frevi aguante los picos (inscripciones, mesas de examen) sin pagar ni
-- esperar al modelo por la misma pregunta mil veces:
--
-- - frevi_respuestas_guardadas: la primera vez que alguien pregunta algo, la
--   respuesta del modelo queda guardada con la clave de la pregunta (sin tildes,
--   signos ni muletillas). Quien pregunte lo mismo después, en esa misma versión
--   publicada y antes de que venza, recibe ese texto al instante y sin costo.
--   Se tira sola cuando se publica otra versión (la clave lleva la publicación),
--   cuando vence (por defecto, al terminar el día) y cuando alguien la marca Mal
--   o un estudiante la reformula. Ver lib/frevi/guardadas.ts.
-- - frevi_mensajes.ms_primer_texto y ms_total: cuánto tardó cada respuesta del
--   modelo (hasta el primer texto y en total), para medir antes y después.
-- - frevi_mensajes.guardada_id y origen 'guardada': qué respuesta guardada se
--   sirvió.
-- - frevi_conversaciones.red: en el chat público, huella cifrada de la IP. La
--   huella de la persona pasa a ser la del dispositivo (cookie firmada), así una
--   red compartida (el wifi de la facultad) no comparte los límites de cada
--   alumno, y la red tiene su propio tope que no se esquiva borrando cookies.
--
-- Solo agrega columnas, una tabla e índices, y amplía un check: no borra ni
-- cambia datos. Se aplica con: npx tsx db/frevi/migrar.ts (usa FREVI_DATABASE_URL).

begin;

-- 1. Tiempos y origen 'guardada' en los mensajes.
alter table frevi_mensajes
  add column if not exists ms_primer_texto integer,
  add column if not exists ms_total integer,
  add column if not exists guardada_id uuid;

alter table frevi_mensajes drop constraint if exists frevi_mensajes_origen_check;
alter table frevi_mensajes
  add constraint frevi_mensajes_origen_check check (origen in ('modelo', 'faq', 'fijo', 'limite', 'guardada'));

-- Para contar rápido las llamadas al modelo del último minuto (tope global).
create index if not exists frevi_mensajes_origen_fecha_idx
  on frevi_mensajes (organizacion_id, origen, creado_el)
  where rol = 'frevi';

-- 2. Red (huella de la IP) en las conversaciones públicas.
alter table frevi_conversaciones add column if not exists red text;
alter table frevi_conversaciones drop constraint if exists frevi_conversaciones_red_check;
alter table frevi_conversaciones add constraint frevi_conversaciones_red_check
  check (red is null or (canal = 'publico' and red ~ '^[0-9a-f]{64}$'));
create index if not exists frevi_conversaciones_red_idx
  on frevi_conversaciones (organizacion_id, red, creado_el) where red is not null;

-- 3. Respuestas guardadas.
create table if not exists frevi_respuestas_guardadas (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  publicacion_id  uuid not null references frevi_publicaciones(id) on delete cascade,
  clave           text not null,
  -- La respuesta del modelo de la que salió (si se borra, la guardada queda igual).
  mensaje_id      uuid references frevi_mensajes(id) on delete set null,
  -- Pregunta tal como la hizo el primero (ya con los datos personales tapados), para la revisión.
  pregunta        text not null,
  texto           text not null,
  -- activa: se sirve. pendiente: espera que alguien de la SAE la apruebe
  -- (FREVI_CACHE_REVISION=1). descartada: no se sirve más.
  estado          text not null default 'activa' check (estado in ('activa', 'pendiente', 'descartada')),
  motivo_descarte text,
  usos            integer not null default 0,
  vence_el        timestamptz not null,
  revisado_por    uuid,
  creado_el       timestamptz not null default now(),
  ultimo_uso_el   timestamptz
);
-- Una por pregunta y versión publicada: la primera que llega queda.
create unique index if not exists frevi_respuestas_guardadas_clave_idx
  on frevi_respuestas_guardadas (organizacion_id, publicacion_id, clave);
create index if not exists frevi_respuestas_guardadas_estado_idx
  on frevi_respuestas_guardadas (organizacion_id, estado, vence_el);
create index if not exists frevi_respuestas_guardadas_mensaje_idx
  on frevi_respuestas_guardadas (mensaje_id) where mensaje_id is not null;
create index if not exists frevi_mensajes_guardada_idx
  on frevi_mensajes (guardada_id) where guardada_id is not null;

-- RLS forzado por organización, igual que en 001 y 003.
alter table frevi_respuestas_guardadas enable row level security;
alter table frevi_respuestas_guardadas force row level security;
grant select, insert, update, delete on frevi_respuestas_guardadas to frevi_app;
drop policy if exists frevi_respuestas_guardadas_por_organizacion on frevi_respuestas_guardadas;
create policy frevi_respuestas_guardadas_por_organizacion on frevi_respuestas_guardadas
  using (organizacion_id = frevi_org_actual())
  with check (organizacion_id = frevi_org_actual());
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on frevi_respuestas_guardadas from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on frevi_respuestas_guardadas from authenticated;
  end if;
end $$;

commit;
