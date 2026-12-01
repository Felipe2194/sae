-- Accesos rápidos por defecto (lib/accesos-default.ts) para las
-- organizaciones que ya existen. Las nuevas los reciben al crearse en
-- /plataforma. Se agregan al final de la lista de cada organización y se
-- saltean donde ya haya un acceso general con esa misma URL (con o sin "/"
-- final), para no duplicar uno que alguien ya cargó a mano.

insert into acceso_rapido (organizacion_id, etiqueta, url, orden)
select o.id,
       d.etiqueta,
       d.url,
       coalesce(
         (select max(ar.orden) from acceso_rapido ar
           where ar.organizacion_id = o.id
             and ar.area_id is null and ar.viaje_id is null),
         -1
       ) + d.pos
from organizacion o
cross join (values
  (1, 'Blanqueo Autogestión / Sistema de inscripción', 'https://tic.frvm.utn.edu.ar'),
  (2, 'Residencias', 'https://residencias.frvm.utn.edu.ar')
) as d (pos, etiqueta, url)
where not exists (
  select 1 from acceso_rapido ar
  where ar.organizacion_id = o.id
    and ar.area_id is null and ar.viaje_id is null
    and rtrim(lower(ar.url), '/') = rtrim(lower(d.url), '/')
);
