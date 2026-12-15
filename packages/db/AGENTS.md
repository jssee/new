# packages/db

The schema (`src/schema/`), the migrations (`migrations/`) and `createDb`, the client factory.

## Who touches the database

- Only `packages/api` queries the database, through `context.db`.
- The web app owns the one pool (`apps/web/src/lib/server/db.ts`). `createDb` opens a new pool on every call, so nothing else calls it.

## Changing the schema

- While iterating, `bun run db:push` syncs the schema to this checkout's local database. It refuses any database that isn't local.
- Before merge: rebase onto `main`, run `bun run db:generate`, and commit the generated SQL and `migrations/meta/`. Generating before the rebase gives two branches the same migration number. `bun run check` fails while the schema has changes without a migration.
- `bun run db:rehearse` resets the local database and applies every migration. CI does the same on an empty database before it runs `verify`.
- Never edit a committed migration. Generate a new one. CI fails a pull request that changes or deletes one.
- Keep changes expand-only. Vercel deploys before CI migrates production, so add columns and tables before code depends on them, and remove them in a later change.
