-- Módulo "Mails": plantillas con variables, envío individual a cada alumno
-- desde la cuenta institucional y registro de cada mail. Reemplaza el
-- copiar/pegar en Outlook de a 10 destinatarios (más que eso caía en spam).
--
-- Decisiones de diseño:
-- - Un mail por alumno, nunca un mail con muchos destinatarios: es lo que
--   evita el spam y permite personalizar (nombre, condición por materia…).
-- - mail_envio guarda el asunto y el cuerpo EXACTOS que se mandaron (ya con
--   las variables reemplazadas), no solo la plantilla: la plantilla puede
--   cambiar después y el registro tiene que decir qué recibió cada uno.
-- - La cola es la propia tabla: estado + proximo_intento. La procesa la app
--   (lib/mails/cola.ts) con `for update skip locked`, como superuser, así
--   que sae_app no actualiza ni borra envíos. Nada se borra: un envío que no
--   se quiere mandar se cancela.
-- - clave_idempotencia evita mandar dos veces el mismo mail automático
--   (ej. "autogestión creada" del mismo alumno si se tilda dos veces).
-- - modulo dice de qué módulo es la plantilla/envío: quien ve Seminario ve
--   en la ficha del alumno los mails del seminario aunque no tenga el
--   permiso de Mails.

create table mail_plantilla (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizacion (id),
  modulo text not null default 'general' check (modulo in ('general', 'seminario', 'becas')),
  -- Plantillas sugeridas: la clave las identifica para no cargarlas dos veces.
  clave text,
  nombre text not null,
  asunto text not null,
  cuerpo text not null,
  version integer not null default 1,
  activa boolean not null default true,
  creada_por uuid references usuario (id) on delete set null,
  creada_en timestamptz not null default now(),
  actualizada_por uuid references usuario (id) on delete set null,
  actualizada_en timestamptz not null default now(),
  unique (organizacion_id, nombre),
  unique (organizacion_id, clave)
);

-- Una tanda = un envío masivo (filtro de alumnos + plantilla).
create table mail_tanda (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizacion (id),
  plantilla_id uuid references mail_plantilla (id) on delete set null,
  plantilla_version integer,
  modulo text not null default 'general' check (modulo in ('general', 'seminario', 'becas')),
  descripcion text not null,
  total integer not null default 0,
  creada_por uuid references usuario (id) on delete set null,
  creada_en timestamptz not null default now()
);

create index mail_tanda_org_idx on mail_tanda (organizacion_id, creada_en desc);

create table mail_envio (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizacion (id),
  tanda_id uuid references mail_tanda (id) on delete set null,
  plantilla_id uuid references mail_plantilla (id) on delete set null,
  plantilla_version integer,
  modulo text not null default 'general' check (modulo in ('general', 'seminario', 'becas')),
  -- tanda (envío masivo), automatico (disparador), prueba (a uno mismo), individual.
  motivo text not null check (motivo in ('tanda', 'automatico', 'prueba', 'individual')),
  estudiante_id uuid references estudiante (id) on delete set null,
  destinatario text not null check (destinatario ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  asunto text not null,
  cuerpo_texto text not null,
  cuerpo_html text not null,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'enviando', 'enviado', 'simulado', 'fallido', 'cancelado')),
  intentos integer not null default 0,
  proximo_intento timestamptz not null default now(),
  ultimo_error text,
  proveedor text,
  mensaje_id text,
  enviado_en timestamptz,
  disparado_por uuid references usuario (id) on delete set null,
  clave_idempotencia text,
  creado_en timestamptz not null default now(),
  unique (organizacion_id, clave_idempotencia)
);

-- La cola: solo lo que está por mandarse.
create index mail_envio_cola_idx on mail_envio (proximo_intento) where estado = 'pendiente';
create index mail_envio_org_idx on mail_envio (organizacion_id, creado_en desc);
create index mail_envio_estudiante_idx on mail_envio (estudiante_id);
create index mail_envio_tanda_idx on mail_envio (tanda_id);
-- Para el límite por minuto (enviados recién).
create index mail_envio_enviado_idx on mail_envio (enviado_en) where enviado_en is not null;

-- Qué plantilla se manda sola ante cada evento (ej. "autogestión creada").
-- Los eventos posibles están definidos en el código (lib/mails/eventos.ts).
create table mail_disparador (
  organizacion_id uuid not null references organizacion (id),
  evento text not null,
  plantilla_id uuid not null references mail_plantilla (id) on delete cascade,
  activo boolean not null default true,
  actualizado_por uuid references usuario (id) on delete set null,
  actualizado_en timestamptz not null default now(),
  primary key (organizacion_id, evento)
);

-- === RLS ======================================================================

alter table mail_plantilla enable row level security;
alter table mail_tanda enable row level security;
alter table mail_envio enable row level security;
alter table mail_disparador enable row level security;

-- Plantillas: las ve quien tenga Mails o el módulo de la plantilla (para
-- elegir cuál mandar desde Seminario/Becas); las edita quien sea editor de
-- Mails. No se borran: se desactivan (el registro las referencia).
create policy "mail_plantilla_select" on mail_plantilla for select
  using (
    organizacion_id = mi_organizacion_id()
    and (tengo_permiso('mails') or (modulo <> 'general' and tengo_permiso(modulo)))
  );
create policy "mail_plantilla_insert" on mail_plantilla for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('mails', 'editor'));
create policy "mail_plantilla_update" on mail_plantilla for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('mails', 'editor'))
  with check (organizacion_id = mi_organizacion_id());

-- Tandas y envíos: se crean desde Mails (editor) o, para los automáticos y
-- tandas de un módulo, desde ese módulo (editor). La cola los actualiza como
-- superuser: sae_app no tiene UPDATE ni DELETE.
create policy "mail_tanda_select" on mail_tanda for select
  using (
    organizacion_id = mi_organizacion_id()
    and (tengo_permiso('mails') or (modulo <> 'general' and tengo_permiso(modulo)))
  );
create policy "mail_tanda_insert" on mail_tanda for insert
  with check (
    organizacion_id = mi_organizacion_id()
    and (tengo_permiso('mails', 'editor') or (modulo <> 'general' and tengo_permiso(modulo, 'editor')))
  );

create policy "mail_envio_select" on mail_envio for select
  using (
    organizacion_id = mi_organizacion_id()
    and (tengo_permiso('mails') or (modulo <> 'general' and tengo_permiso(modulo)))
  );
create policy "mail_envio_insert" on mail_envio for insert
  with check (
    organizacion_id = mi_organizacion_id()
    and estado = 'pendiente'
    and (tengo_permiso('mails', 'editor') or (modulo <> 'general' and tengo_permiso(modulo, 'editor')))
  );

-- Lectura para toda la organización: no tiene datos personales y la acción
-- de Seminario que marca "autogestión creada" tiene que poder ver si hay
-- un mail configurado para ese evento.
create policy "mail_disparador_select" on mail_disparador for select
  using (organizacion_id = mi_organizacion_id());
create policy "mail_disparador_insert" on mail_disparador for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('mails', 'editor'));
create policy "mail_disparador_update" on mail_disparador for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('mails', 'editor'))
  with check (organizacion_id = mi_organizacion_id());
create policy "mail_disparador_delete" on mail_disparador for delete
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('mails', 'editor'));

-- 002 dio "all tables" a sae_app; acá se recorta a lo que corresponde.
revoke all on mail_plantilla, mail_tanda, mail_envio, mail_disparador from sae_app;
grant select, insert, update on mail_plantilla to sae_app;
grant select, insert on mail_tanda to sae_app;
grant select, insert on mail_envio to sae_app;
grant select, insert, update, delete on mail_disparador to sae_app;
