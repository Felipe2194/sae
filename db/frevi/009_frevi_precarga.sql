-- Frevi en Supabase · 009: precarga diaria y formas distintas de una pregunta.
--
-- Sigue a la 008 (respuestas guardadas) y no depende de la 007 (facultades).
--
-- - frevi_respuestas_guardadas.clave_contenido: la pregunta sin relleno ni
--   plurales ("cuándo cierran las inscripciones" y "me decís cuando cierran
--   inscripciones" dan la misma). Así una forma apenas distinta de escribir la
--   misma pregunta recibe la respuesta guardada. Ver lib/frevi/guardadas.ts.
-- - frevi_respuestas_guardadas.origen: 'alumno' (salió de la pregunta de un
--   alumno) o 'precarga' (la dejó lista la precarga de la mañana).
-- - frevi_conversaciones.canal 'precarga': la precarga guarda ahí lo que gastó
--   cada respuesta, así el tope de gasto del día la cuenta igual que a las demás.
--   No tiene usuario ni huella. Ver lib/frevi/precarga.ts.
--
-- Solo agrega columnas e índices, y amplía un check: no borra ni cambia datos.
-- Se aplica con: npx tsx db/frevi/migrar.ts (usa FREVI_DATABASE_URL).

begin;

alter table frevi_respuestas_guardadas
  add column if not exists clave_contenido text,
  add column if not exists origen text not null default 'alumno';
alter table frevi_respuestas_guardadas drop constraint if exists frevi_respuestas_guardadas_origen_check;
alter table frevi_respuestas_guardadas
  add constraint frevi_respuestas_guardadas_origen_check check (origen in ('alumno', 'precarga'));

create index if not exists frevi_respuestas_guardadas_contenido_idx
  on frevi_respuestas_guardadas (organizacion_id, publicacion_id, clave_contenido)
  where clave_contenido is not null;

alter table frevi_conversaciones drop constraint if exists frevi_conversaciones_canal_check;
alter table frevi_conversaciones
  add constraint frevi_conversaciones_canal_check check (canal in ('prueba', 'publico', 'precarga'));

commit;
