-- Tokens personales para la API de solo lectura (/api/v1/*).
--
-- Cada integrante genera los suyos en /perfil para conectar un agente
-- (ChatGPT, Claude, n8n, un script) y consultar novedades, tareas, agenda y
-- visitas. El agente ve exactamente lo mismo que esa persona en la app:
-- las rutas corren con withUser(usuario_id), así que RLS aplica igual.
--
-- Del token solo se guarda el SHA-256: el valor completo se muestra una
-- única vez al crearlo. `prefijo` (los primeros caracteres) es para que la
-- persona reconozca cuál es cuál en la lista sin exponer el resto.

create table token_api (
  id              uuid primary key default gen_random_uuid(),
  usuario_id      uuid not null references usuario (id) on delete cascade,
  organizacion_id uuid not null references organizacion (id),
  nombre          text not null check (char_length(nombre) between 1 and 60),
  token_hash      text not null unique,
  prefijo         text not null,
  creado_en       timestamptz not null default now(),
  ultimo_uso_en   timestamptz,
  revocado_en     timestamptz
);

create index token_api_usuario_id_idx on token_api (usuario_id);

alter table token_api enable row level security;

-- Privados: cada quien ve, crea y revoca solo los suyos. La búsqueda por
-- hash al autenticar un pedido (lib/api/autenticar.ts) va por la conexión
-- superuser, porque todavía no hay usuario al que bajar con withUser().
create policy "token_api_select" on token_api for select
  using (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id());
create policy "token_api_insert" on token_api for insert
  with check (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id());
create policy "token_api_update" on token_api for update
  using (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id())
  with check (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id());

grant select, insert on token_api to sae_app;
-- Desde la app solo se puede revocar; ultimo_uso_en lo escribe la API.
grant update (revocado_en) on token_api to sae_app;
