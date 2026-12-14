-- Conector MCP con OAuth 2.1 en vez de tokens copiados a mano.
--
-- Los tokens personales `sae_...` de 070_token_api.sql se reemplazan: la
-- persona agrega el conector en su IA (Claude, ChatGPT), inicia sesión en
-- SAE y toca "Permitir". La IA recibe un token de acceso que vence en una
-- hora y uno de renovación que se cambia por otro en cada uso (si alguien
-- reusa uno viejo, se corta la conexión entera). Nadie copia ni pega claves.
--
-- Todas las tablas de tokens se leen y escriben desde los endpoints OAuth
-- con la conexión superuser (todavía no hay usuario al que bajar con
-- withUser). Desde la app, sae_app solo ve sus conexiones para listarlas y
-- revocarlas en /perfil.

-- Los tokens viejos dejan de existir: cualquiera que se haya generado o
-- compartido queda inutilizable.
drop table if exists token_api;

-- Apps que se registraron solas (Dynamic Client Registration, RFC 7591).
-- Son clientes públicos: sin secreto, la seguridad la da PKCE.
create table oauth_cliente (
  id            text primary key,
  nombre        text not null,
  redirect_uris text[] not null,
  creado_en     timestamptz not null default now()
);

-- Códigos de autorización: un solo uso, 5 minutos.
create table oauth_codigo (
  codigo_hash    text primary key,
  cliente_id     text not null references oauth_cliente (id) on delete cascade,
  usuario_id     uuid not null references usuario (id) on delete cascade,
  redirect_uri   text not null,
  code_challenge text not null,
  recurso        text,
  expira_en      timestamptz not null,
  usado_en       timestamptz
);

-- Una conexión = una autorización de una persona a una app. Es lo que se
-- lista y se revoca en /perfil.
create table oauth_conexion (
  id              uuid primary key default gen_random_uuid(),
  cliente_id      text not null references oauth_cliente (id) on delete cascade,
  usuario_id      uuid not null references usuario (id) on delete cascade,
  organizacion_id uuid not null references organizacion (id),
  recurso         text,
  creada_en       timestamptz not null default now(),
  ultimo_uso_en   timestamptz,
  revocada_en     timestamptz
);

create index oauth_conexion_usuario_id_idx on oauth_conexion (usuario_id);

-- Tokens de una conexión. Solo se guarda el SHA-256.
create table oauth_token (
  hash        text primary key,
  conexion_id uuid not null references oauth_conexion (id) on delete cascade,
  tipo        text not null check (tipo in ('acceso', 'renovacion')),
  expira_en   timestamptz not null,
  usado_en    timestamptz
);

create index oauth_token_conexion_id_idx on oauth_token (conexion_id);

alter table oauth_cliente enable row level security;
alter table oauth_codigo enable row level security;
alter table oauth_conexion enable row level security;
alter table oauth_token enable row level security;

-- /perfil: cada quien ve y revoca solo sus conexiones.
create policy "oauth_conexion_select" on oauth_conexion for select
  using (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id());
create policy "oauth_conexion_update" on oauth_conexion for update
  using (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id())
  with check (usuario_id = mi_usuario_id() and organizacion_id = mi_organizacion_id());

grant select on oauth_conexion to sae_app;
grant update (revocada_en) on oauth_conexion to sae_app;

-- El nombre de la app, para mostrarlo en la lista. No hay datos sensibles
-- en oauth_cliente, pero se abre solo lo necesario.
create policy "oauth_cliente_select" on oauth_cliente for select using (true);
grant select (id, nombre) on oauth_cliente to sae_app;
