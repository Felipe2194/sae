# Instrucciones de revisión

Una falla en este repo es que un usuario vea o cambie datos de otra organización, o que un alumno vea datos de otro alumno (becas, DNI, mails, consultas a Frevi). Eso siempre es Importante.

- Toda afirmación sobre el comportamiento lleva archivo y línea como evidencia.
- Si un bug es parte de un patrón, decilo, para que se arreglen todos los casos.
- Una consulta nueva que corre con `sql` directo en vez de `withUser` (`lib/db.ts`) saltea RLS: revisá que no sea en nombre de un usuario.
- Una tabla nueva en una migración necesita `enable row level security`, sus políticas y su prueba en `db/tests/rls-*.test.ts`.
- Cuando cambian Frevi o el chat público, revisá el tope de gasto, la caché de respuestas y que una respuesta guardada no pueda mostrar datos de otra persona: fueron las fallas que encontró la prueba de ataque del 18/12.
- El repo es público: un mail, DNI, teléfono o clave en el diff es Importante.
- Salteá lockfiles, código generado y lo que CI ya chequea (lint, tipos, tests, build).
- Estilo y nombres son Nit. Reportá cinco como máximo.
