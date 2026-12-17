-- Frevi en Supabase · 003: señales automáticas para la bandeja (etapa 1 del
-- plan de crecimiento).
--
-- Cada consulta deja pistas sin que nadie tenga que marcar nada:
-- - sin_dato: Frevi dijo que no tenía el dato (marca oculta del modelo o una
--   frase como "no tengo ese dato"). La lista de esas preguntas dice qué
--   fichas faltan.
-- - reformulada: el estudiante volvió a preguntar lo mismo con otras palabras
--   a los pocos minutos. Casi seguro la respuesta anterior no le sirvió.
--
-- frevi_mensajes.clave guarda la pregunta sin tildes, signos ni muletillas
-- ("hola", "che", "gracias") para agrupar las que son iguales. La usan la
-- pestaña Señales y el ranking semanal (etapa 2).
--
-- Solo agrega columnas, una tabla e índices: no borra ni cambia datos.
-- Se aplica con: npx tsx db/frevi/migrar.ts (usa FREVI_DATABASE_URL).

begin;

-- 1. Clave de la pregunta y marca de "no tenía el dato" en la respuesta.
alter table frevi_mensajes
  add column if not exists clave text,
  add column if not exists sin_dato boolean not null default false;

create index if not exists frevi_mensajes_clave_idx
  on frevi_mensajes (organizacion_id, clave, creado_el)
  where rol = 'estudiante' and clave is not null;

-- 2. Señales: una fila por respuesta y por tipo. Se agrupan en pantalla por
--    la clave de la pregunta que la originó.
create table if not exists frevi_senales (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null,
  -- La respuesta de Frevi que dio la señal (la pregunta es la anterior de la conversación).
  mensaje_id      uuid not null references frevi_mensajes(id) on delete cascade,
  tipo            text not null check (tipo in ('sin_dato', 'reformulada')),
  -- Clave de la pregunta, copiada para agrupar sin otra consulta.
  clave           text not null,
  -- En una reformulada: cómo volvió a preguntar el estudiante (ya enmascarado).
  detalle         text,
  estado          text not null default 'abierta'
                  check (estado in ('abierta', 'vista', 'descartada')),
  faq_id          uuid references frevi_faq(id) on delete set null,
  revisado_por    uuid,
  revisado_el     timestamptz,
  creado_el       timestamptz not null default now(),
  unique (mensaje_id, tipo)
);
create index if not exists frevi_senales_estado_idx
  on frevi_senales (organizacion_id, estado, creado_el);
create index if not exists frevi_senales_clave_idx
  on frevi_senales (organizacion_id, clave);

-- RLS forzado por organización, igual que en 001.
alter table frevi_senales enable row level security;
alter table frevi_senales force row level security;
grant select, insert, update, delete on frevi_senales to frevi_app;
drop policy if exists frevi_senales_por_organizacion on frevi_senales;
create policy frevi_senales_por_organizacion on frevi_senales
  using (organizacion_id = frevi_org_actual())
  with check (organizacion_id = frevi_org_actual());
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on frevi_senales from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on frevi_senales from authenticated;
  end if;
end $$;

commit;
