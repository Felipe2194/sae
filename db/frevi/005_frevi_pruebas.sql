-- Frevi en Supabase · 005: pruebas antes de publicar (etapa 3 del plan de crecimiento).
--
-- El botón "Correr pruebas" de la bandeja corre el set de pruebas contra lo
-- aprobado (lo que se publicaría) en segundo plano y guarda cada resultado a
-- medida que llega. Al publicar desde la bandeja se compara con la corrida de
-- referencia (la de la publicación anterior): si una prueba que pasaba ahora
-- falla, se frena, salvo que el aprobador deje una nota.
--
-- - frevi_corridas suma estado, avance y la huella de lo que se probó
--   (base_hash), para saber si la corrida corresponde a lo que se va a publicar.
--   Una sola corrida en marcha por organización.
-- - frevi_resultados: un resultado por prueba y corrida.
-- - frevi_pruebas suma faq_id: cada ficha aprobada tiene su prueba (código C###),
--   que se actualiza si la ficha cambia.
--
-- Solo agrega columnas e índices: no borra ni cambia datos. Las corridas que
-- ya existían quedan como terminadas.
-- Se aplica con: npx tsx db/frevi/migrar.ts (usa FREVI_DATABASE_URL).

begin;

alter table frevi_corridas
  add column if not exists estado text not null default 'terminada'
    check (estado in ('corriendo', 'terminada', 'error', 'cortada')),
  add column if not exists total integer,
  add column if not exists hechas integer not null default 0,
  add column if not exists base_hash text,
  add column if not exists error text,
  add column if not exists terminado_el timestamptz;

create unique index if not exists frevi_corridas_una_en_marcha
  on frevi_corridas (organizacion_id) where estado = 'corriendo';
create index if not exists frevi_corridas_recientes_idx
  on frevi_corridas (organizacion_id, creado_el desc);

create unique index if not exists frevi_resultados_corrida_prueba
  on frevi_resultados (corrida_id, prueba_id);

alter table frevi_pruebas
  add column if not exists faq_id uuid references frevi_faq(id) on delete set null,
  add column if not exists creado_el timestamptz not null default now();

create unique index if not exists frevi_pruebas_faq
  on frevi_pruebas (faq_id) where faq_id is not null;

commit;
