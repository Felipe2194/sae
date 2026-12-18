-- Frevi en Supabase · 004: variantes propuestas (etapa 2 del plan de crecimiento).
--
-- El ranking semanal agrupa las preguntas parecidas de los estudiantes. Cuando
-- un grupo ya tiene ficha, las formas en que los estudiantes preguntaron se
-- pueden sumar como variantes: así la próxima vez esa forma exacta se contesta
-- con la ficha aprobada, sin modelo.
--
-- Las variantes nuevas entran a una columna aparte, variantes_propuestas, y no
-- a variantes: la ficha sigue aprobada (y publicada) mientras un aprobador las
-- revisa. Al aprobarlas pasan a variantes y llegan al chat con la próxima
-- publicación.
--
-- Solo agrega una columna: no borra ni cambia datos.
-- Se aplica con: npx tsx db/frevi/migrar.ts (usa FREVI_DATABASE_URL).

begin;

alter table frevi_faq
  add column if not exists variantes_propuestas text[] not null default '{}';

commit;
