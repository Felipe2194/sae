-- Asistencia a actividades de becas: quienes certifican la beca tienen que
-- ir a actividades, y la SAE necesita saber quiénes fueron sin hacer fila,
-- sin un QR en pantalla y sin que se lo pasen entre ellos.
--
-- Cómo funciona (decisiones del usuario, 2026-12-17):
-- - Quien coordina abre la asistencia desde su celular, en el lugar: se
--   genera un código corto para decir en voz alta ("TIGRE 482") que vence en
--   pocos minutos, y SU ubicación de ese momento pasa a ser el centro. Así el
--   centro tiene el mismo error de GPS que el de los estudiantes (adentro de
--   un edificio el GPS erra 100–200 m) y no hay que marcar nada en un mapa.
-- - El estudiante entra a /asistencia (pública, sin cuenta), pone su DNI y el
--   código, y el celular manda su ubicación. Fuera del radio no se registra.
-- - Cualquiera del padrón (tabla estudiante) puede registrarse, tenga la beca
--   que tenga.
-- - Un celular registra un solo DNI por actividad (cookie propia): corta el
--   "anotame a mí también" del amigo que sí vino.
-- - Sin ubicación válida, la persona se acerca a quien coordina y la marcan a
--   mano (modo 'manual', queda quién la marcó).
-- - Los intentos rechazados quedan registrados para poder revisarlos.

create table beca_actividad (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizacion (id),
  nombre text not null,
  fecha date not null,
  lugar text,
  notas text,
  radio_m integer not null default 200 check (radio_m between 50 and 2000),
  -- Código vigente (sin espacios, en mayúsculas) y hasta cuándo vale. Se
  -- reemplaza cada vez que se vuelve a pedir asistencia.
  codigo text,
  codigo_vence_en timestamptz,
  centro_lat double precision,
  centro_lng double precision,
  centro_precision_m integer,
  creado_por uuid references usuario (id) on delete set null,
  creado_en timestamptz not null default now()
);

create index beca_actividad_org_fecha_idx on beca_actividad (organizacion_id, fecha);
-- La página pública busca la actividad solo por el código: no puede haber
-- dos iguales. Los códigos viejos se liberan al abrir uno nuevo.
create unique index beca_actividad_codigo_idx on beca_actividad (codigo) where codigo is not null;

create table beca_asistencia (
  actividad_id uuid not null references beca_actividad (id) on delete cascade,
  estudiante_id uuid not null references estudiante (id) on delete cascade,
  modo text not null check (modo in ('codigo', 'manual')),
  registrada_en timestamptz not null default now(),
  distancia_m integer,
  precision_m integer,
  dispositivo text,
  marcada_por uuid references usuario (id) on delete set null,
  primary key (actividad_id, estudiante_id)
);

create index beca_asistencia_estudiante_idx on beca_asistencia (estudiante_id);
-- Un celular, una persona por actividad. Las manuales van sin dispositivo
-- (null no choca con null).
create unique index beca_asistencia_dispositivo_idx on beca_asistencia (actividad_id, dispositivo)
  where dispositivo is not null;

create table beca_asistencia_rechazo (
  id uuid primary key default gen_random_uuid(),
  actividad_id uuid not null references beca_actividad (id) on delete cascade,
  dni text not null,
  motivo text not null check (motivo in ('lejos', 'sin_ubicacion', 'otro_celular', 'no_padron')),
  distancia_m integer,
  precision_m integer,
  dispositivo text,
  creado_en timestamptz not null default now()
);

create index beca_asistencia_rechazo_actividad_idx on beca_asistencia_rechazo (actividad_id);

-- === RLS ======================================================================
-- Igual que el resto de Becas (061): leer con permiso de lector, cambiar con
-- editor. La página pública escribe con `sql` directo (sin sesión), como la
-- inscripción a viajes.

alter table beca_actividad enable row level security;
alter table beca_asistencia enable row level security;
alter table beca_asistencia_rechazo enable row level security;

create policy "beca_actividad_select" on beca_actividad for select
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas'));
create policy "beca_actividad_insert" on beca_actividad for insert
  with check (organizacion_id = mi_organizacion_id() and tengo_permiso('becas', 'editor'));
create policy "beca_actividad_update" on beca_actividad for update
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas', 'editor'))
  with check (organizacion_id = mi_organizacion_id());
create policy "beca_actividad_delete" on beca_actividad for delete
  using (organizacion_id = mi_organizacion_id() and tengo_permiso('becas', 'editor'));

create policy "beca_asistencia_select" on beca_asistencia for select
  using (
    tengo_permiso('becas')
    and exists (
      select 1 from beca_actividad a
      where a.id = beca_asistencia.actividad_id and a.organizacion_id = mi_organizacion_id()
    )
  );
create policy "beca_asistencia_insert" on beca_asistencia for insert
  with check (
    tengo_permiso('becas', 'editor')
    and exists (
      select 1 from beca_actividad a
      where a.id = beca_asistencia.actividad_id and a.organizacion_id = mi_organizacion_id()
    )
    and exists (
      select 1 from estudiante e
      where e.id = beca_asistencia.estudiante_id and e.organizacion_id = mi_organizacion_id()
    )
  );
create policy "beca_asistencia_delete" on beca_asistencia for delete
  using (
    tengo_permiso('becas', 'editor')
    and exists (
      select 1 from beca_actividad a
      where a.id = beca_asistencia.actividad_id and a.organizacion_id = mi_organizacion_id()
    )
  );

create policy "beca_asistencia_rechazo_select" on beca_asistencia_rechazo for select
  using (
    tengo_permiso('becas')
    and exists (
      select 1 from beca_actividad a
      where a.id = beca_asistencia_rechazo.actividad_id and a.organizacion_id = mi_organizacion_id()
    )
  );

grant select, insert, update, delete on beca_actividad to sae_app;
grant select, insert, delete on beca_asistencia to sae_app;
grant select on beca_asistencia_rechazo to sae_app;
