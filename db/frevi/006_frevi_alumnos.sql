-- Frevi en Supabase · 006: chat público y Bien/Mal de los alumnos (etapa 4 del
-- plan de crecimiento).
--
-- - frevi_conversaciones.huella: en el chat público no se guarda quién pregunta
--   ni su IP. Se guarda una huella cifrada de la IP (HMAC con un secreto que
--   solo tiene el servidor) para los límites de uso y los bloqueos.
-- - frevi_feedback.fuente: 'equipo' (como hasta ahora) o 'alumno'. La marca de
--   un alumno no tiene usuario, y hay una sola por respuesta. Las marcas de
--   alumnos no entran una por una a la bandeja del equipo: suman una señal
--   'alumno' al grupo de la pregunta, que aparece en Señales con 2 Mal o con un
--   dato viejo.
-- - frevi_borrar_publico(): borra las conversaciones públicas de más de 90 días
--   (con sus mensajes, marcas y señales) y los bloqueos vencidos hace 90 días.
--   La llama /api/cron/frevi-borrar todos los días.
--
-- Solo agrega columnas, índices y una función, y amplía un check: no borra ni
-- cambia datos. Se aplica con: npx tsx db/frevi/migrar.ts (usa FREVI_DATABASE_URL).

begin;

alter table frevi_conversaciones add column if not exists huella text;
alter table frevi_conversaciones drop constraint if exists frevi_conversaciones_huella_check;
alter table frevi_conversaciones add constraint frevi_conversaciones_huella_check
  check (huella is null or (canal = 'publico' and huella ~ '^[0-9a-f]{64}$'));
create index if not exists frevi_conversaciones_huella_idx
  on frevi_conversaciones (organizacion_id, huella, creado_el) where huella is not null;

alter table frevi_feedback
  add column if not exists fuente text not null default 'equipo' check (fuente in ('equipo', 'alumno'));
alter table frevi_feedback drop constraint if exists frevi_feedback_alumno_sin_usuario;
alter table frevi_feedback add constraint frevi_feedback_alumno_sin_usuario
  check (fuente = 'equipo' or usuario_id is null);
create unique index if not exists frevi_feedback_una_de_alumno
  on frevi_feedback (mensaje_id) where fuente = 'alumno';

alter table frevi_senales drop constraint if exists frevi_senales_tipo_check;
alter table frevi_senales add constraint frevi_senales_tipo_check
  check (tipo in ('sin_dato', 'reformulada', 'alumno'));

-- Corre con el rol de la app (frevi_app) dentro de la organización fijada:
-- RLS sigue filtrando por organización.
create or replace function frevi_borrar_publico(dias integer default 90)
returns integer
language plpgsql
security invoker
as $$
declare borradas integer;
begin
  delete from frevi_conversaciones
  where canal = 'publico' and creado_el < now() - make_interval(days => dias);
  get diagnostics borradas = row_count;
  delete from frevi_bloqueos
  where clave like 'huella:%' and hasta < now() - make_interval(days => dias);
  return borradas;
end;
$$;
revoke all on function frevi_borrar_publico(integer) from public;
grant execute on function frevi_borrar_publico(integer) to frevi_app;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function frevi_borrar_publico(integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function frevi_borrar_publico(integer) from authenticated;
  end if;
end $$;

commit;
