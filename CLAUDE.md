@AGENTS.md

## Reglas del repo

- `.env.local` puede apuntar a la base de producción (queda así después de `vercel env pull`). Por eso nada que escriba en la base corre contra ella: los tests y las migraciones locales usan la base de Docker.
- Base local: `docker compose up -d db` (Postgres en `localhost:5433`).
- Tests: `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/sae npm test`. Las pruebas de RLS crean y borran organizaciones y usuarios, y `db/exigir-base-local.ts` las frena si la base no es local.
- Migración local: `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/sae npx tsx db/migrate.ts`. Aplicar migraciones en Neon, mergear y desplegar lo hace Felipe.
- Antes de dar algo por terminado: `npm run lint`, `npx tsc --noEmit` y los tests. El hook de `.claude/hooks/on-stop.sh` los corre solo y CI los vuelve a correr en cada PR.
- El repo es público. Datos personales reales (backups, listados de becas, contactos de colegios, mails) nunca van a un commit, tampoco en scripts de carga o comentarios.
- El aislamiento entre organizaciones lo da RLS en Postgres. Toda consulta hecha en nombre de un usuario va dentro de `withUser` (`lib/db.ts`), que baja al rol `sae_app`; el `sql` directo corre como superuser y saltea RLS, así que queda solo para migraciones, seeds y tareas de sistema.
