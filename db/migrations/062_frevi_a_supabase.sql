-- Frevi se muda a su base propia (Supabase): ver db/frevi/001_frevi.sql.
--
-- El chat consulta y escribe en cada pregunta, y con el chat público para
-- estudiantes iba a mantener Neon despierto todo el día (el mismo motivo por
-- el que se sacó la campana de notificaciones, 352b176). En Neon quedan solo
-- organizacion.frevi_habilitado y frevi_roles, que van con la sesión y los
-- permisos de SAE.
--
-- Lo que se borra se vuelve a cargar en Supabase con scripts/frevi-importar.ts
-- desde el repo asistente-utn (nada estaba aprobado todavía). Se pierden solo
-- las conversaciones de prueba del 14/12/2026.

begin;

drop table if exists
  frevi_resultados,
  frevi_corridas,
  frevi_pruebas,
  frevi_feedback,
  frevi_mensajes,
  frevi_conversaciones,
  frevi_publicacion_items,
  frevi_publicaciones,
  frevi_instrucciones,
  frevi_faq,
  frevi_adjuntos,
  frevi_documento_versiones,
  frevi_documentos;

drop function if exists frevi_borrar_mensajes_publicos_viejos(integer);

commit;
