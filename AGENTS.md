# myapp

## Architecture

Web adapts; API decides.

- `apps/web` owns routing, rendering, form UX and transport.
- `packages/api` owns contracts, authorization and product behavior.
- `packages/db` owns the schema, migrations and the client factory.

Biome enforces each boundary (`biome.jsonc`), so crossing one fails `bun run check`:

- Web code reaches the database only through the API. `noRestrictedImports` bans `@myapp/db` and `#lib/server/db.ts` in `apps/web`, except in the server wiring (`src/lib/server/api.ts` and `db.ts`).
- Only remote functions (`*.remote.ts`) and the HTTP API route (`src/routes/api/`) call procedures. `noRestrictedImports` bans `@myapp/api` and `#lib/server/api.ts` everywhere else in `apps/web`; `@myapp/api/schema` stays importable.
- Each workspace imports only what its own `package.json` declares: `noUndeclaredDependencies`.
- App and package code never reads `process.env` (`noProcessEnv` on `apps/web/src` and `packages/*/src`) or SvelteKit's `$env/*` (`noRestrictedImports`). Packages take configuration as arguments, such as `createDb(databaseUrl)`.
- App and package code never writes to the console: `noConsole`. See `docs/OBSERVABILITY.md`.
- Only the web app's server wiring calls `createDb`. `noRestrictedImports` bans it in `packages/api`.

When a new rule can be expressed as a Biome rule, add it to `biome.jsonc` instead of writing it here, and add the mistake it rejects to `biome.test.ts`, which proves each rule above still fires.

Scripts run with plain `bun run --cwd <dir>` or `--filter`. There is no task orchestrator.

## A new feature is a procedure plus a remote function

Write the procedure in `packages/api` (see `packages/api/AGENTS.md`), call it from a remote function in `apps/web` (see `apps/web/AGENTS.md`), then render it. Extend the layer that already owns a concern instead of adding a new one.

<!-- rename:start -->

Notes is the worked example; copy its shape. Renaming the project removes it.

- Table: `notes` in `packages/db/src/schema/index.ts`, with its migration.
- Procedures: `notes` in `packages/api/src/schema.ts`, `contract.ts` and `router.ts`. `get` shows an expected error; `toNote` maps a row onto the public shape.
- Remote functions: `apps/web/src/lib/notes.remote.ts`, a query, a validated query and a form.
- Pages: `apps/web/src/routes/notes/`, with the form's field errors and the error boundary for a missing note.
- Flows: `notes`, `notes-empty` and `notes-missing` in `verify/flows.ts`.

<!-- rename:end -->

## Env

- `apps/web/.env.schema` declares every config item. Declare an item in the same change that first reads it; `varlock audit` fails on unused items.
- Read config from `ENV` in `varlock/env`.
- Never set `DATABASE_URL` in `.env.local`. Each checkout computes its own; a fixed value makes every worktree share one database.
- Never print secret values. `bun run env:check` validates the env without revealing them.

## Dev server

- Run `bun run setup` first in every checkout, including a fresh worktree. It installs dependencies and creates this checkout's database, and is safe to rerun.
- `bun run dev` serves through portless at `https://myapp.localhost`, or `https://<branch>.myapp.localhost` in a linked worktree.
- The portless proxy needs `bunx portless service install`, once per machine, with sudo. Only a human can run it; ask for it. Until then, `PORTLESS=0 bun run dev` runs plain Vite at `http://localhost:5173`.

## Verification

- `bun run check` must pass: lint, format, types, the env audit and the tests, the same command CI runs. `bun run fix` fixes formatting.
- `bun run verify` proves user-visible behavior: it starts its own dev server, drives each flow in `verify/flows.ts` in a real browser and fails when one doesn't hold. Add or extend a flow in the same change as the behavior, then look at `.evidence/<flow>/` (screenshot, requests, browser console, the server's wide events) before saying it works. `bun run verify <flow>` runs one; `--list` names them.
- In development, every request's wide event is also a JSON line in `apps/web/.evlog/logs/`. Query that instead of guessing what the server did.
- The pre-commit hook fixes staged files and blocks committed secrets. Never skip hooks unless told to.
- Rely on TypeScript for what it guarantees; write tests for behavior it can't check. Tests are `*.test.ts` files beside the code, run by `bun test`. Only pure modules run there: a file that imports `$app/*` needs the dev server.

## Logging

Read `docs/OBSERVABILITY.md` before adding logging, handling errors or changing the hooks.
