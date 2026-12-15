// Proves that biome.jsonc still rejects each boundary crossing it is meant to.
// A later override replaces an earlier one's options instead of merging with
// them, so an edit to the config can drop a rule without any file changing.
//
// When an agent or a person repeats a mistake that a lint rule can describe,
// add the rule to biome.jsonc and the mistake here.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const RESTRICTED_IMPORT = "lint/style/noRestrictedImports";
const UNDECLARED = "lint/correctness/noUndeclaredDependencies";
const PROCESS_ENV = "lint/style/noProcessEnv";
const CONSOLE = "lint/suspicious/noConsole";

const rejected: { name: string; file: string; code: string; rule: string }[] = [
  {
    code: 'export { db } from "#lib/server/db.ts";\n',
    file: "apps/web/src/routes/notes/+page.server.ts",
    name: "a page loads from the database",
    rule: RESTRICTED_IMPORT,
  },
  {
    code: 'export { db } from "../../lib/server/db.ts";\n',
    file: "apps/web/src/routes/notes/+page.server.ts",
    name: "a page reaches the pool by a relative path",
    rule: RESTRICTED_IMPORT,
  },
  {
    code: 'export { createDb } from "@myapp/db";\n',
    file: "apps/web/src/routes/notes/+page.server.ts",
    name: "a page imports the database package",
    rule: RESTRICTED_IMPORT,
  },
  {
    code: 'export * from "@myapp/db/schema";\n',
    file: "apps/web/src/routes/notes/+page.server.ts",
    name: "a page imports the schema's tables",
    rule: RESTRICTED_IMPORT,
  },
  {
    code: 'export { api } from "#lib/server/api.ts";\n',
    file: "apps/web/src/routes/notes/+page.server.ts",
    name: "a page calls a procedure without a remote function",
    rule: RESTRICTED_IMPORT,
  },
  {
    code: 'export { router } from "@myapp/api";\n',
    file: "apps/web/src/lib/notes.ts",
    name: "a component imports the router",
    rule: RESTRICTED_IMPORT,
  },
  {
    code: 'export { db } from "#lib/server/db.ts";\n',
    file: "apps/web/src/lib/notes.remote.ts",
    name: "a remote function queries the database",
    rule: RESTRICTED_IMPORT,
  },
  {
    code: 'export { db } from "#lib/server/db.ts";\n',
    file: "apps/web/src/routes/api/notes/+server.ts",
    name: "the HTTP API route queries the database",
    rule: RESTRICTED_IMPORT,
  },
  {
    code: 'export { env } from "$env/dynamic/private";\n',
    file: "apps/web/src/lib/notes.remote.ts",
    name: "web code reads SvelteKit's env",
    rule: RESTRICTED_IMPORT,
  },
  {
    code: 'export { sql } from "drizzle-orm";\n',
    file: "apps/web/src/lib/notes.remote.ts",
    name: "web code uses a package it doesn't declare",
    rule: UNDECLARED,
  },
  {
    code: "export const url = process.env.DATABASE_URL;\n",
    file: "apps/web/src/lib/notes.ts",
    name: "web code reads process.env",
    rule: PROCESS_ENV,
  },
  {
    code: 'export const warn = () => console.warn("failed");\n',
    file: "apps/web/src/lib/notes.ts",
    name: "web code logs to the console",
    rule: CONSOLE,
  },
  {
    code: 'export { createDb } from "@myapp/db";\n',
    file: "packages/api/src/notes.ts",
    name: "the API opens its own pool",
    rule: RESTRICTED_IMPORT,
  },
  {
    code: "export const url = process.env.DATABASE_URL;\n",
    file: "packages/api/src/notes.ts",
    name: "the API reads process.env",
    rule: PROCESS_ENV,
  },
  {
    code: 'export { ENV } from "varlock/env";\n',
    file: "packages/api/src/notes.ts",
    name: "the API reads the web app's env",
    rule: UNDECLARED,
  },
  {
    code: 'export const log = () => console.log("called");\n',
    file: "packages/api/src/notes.ts",
    name: "the API logs to the console",
    rule: CONSOLE,
  },
  {
    code: "export const url = process.env.DATABASE_URL;\n",
    file: "packages/db/src/notes.ts",
    name: "the database package reads process.env",
    rule: PROCESS_ENV,
  },
];

// The rules must not grow past the boundary they guard.
const allowed: { name: string; file: string; code: string }[] = [
  {
    code: 'export { api } from "#lib/server/api.ts";\n',
    file: "apps/web/src/lib/notes.remote.ts",
    name: "a remote function calls a procedure",
  },
  {
    code: 'export { router } from "@myapp/api";\n',
    file: "apps/web/src/routes/api/notes/+server.ts",
    name: "the HTTP API route serves the router",
  },
  {
    code: 'export { HealthOutput } from "@myapp/api/schema";\n',
    file: "apps/web/src/lib/notes.ts",
    name: "web code imports the API's schemas",
  },
  {
    code: 'export type { Db } from "@myapp/db";\nexport * from "@myapp/db/schema";\n',
    file: "packages/api/src/notes.ts",
    name: "the API imports the database's type and tables",
  },
];

const root = import.meta.dirname;
let sandbox: string;
let categories: Map<string, string[]>;

const sandboxFile = (kind: string, index: number, file: string) =>
  join(kind, String(index), file);

beforeAll(() => {
  // A copy of the lint setup, so the fixtures never sit in the real tree where
  // the build and the type check would see them. Each fixture gets its own
  // copy of the layout, because several share one path.
  sandbox = mkdtempSync(join(tmpdir(), "biome-rules-"));
  const cases = [
    ...rejected.map((fixture, index) => ({ ...fixture, index, kind: "no" })),
    ...allowed.map((fixture, index) => ({ ...fixture, index, kind: "ok" })),
  ];
  const workspaces = execFileSync(
    "git",
    ["ls-files", "apps/*/package.json", "packages/*/package.json"],
    { cwd: root, encoding: "utf8" }
  )
    .trim()
    .split("\n");
  for (const { code, file, index, kind } of cases) {
    const copy = join(sandbox, kind, String(index));
    mkdirSync(copy, { recursive: true });
    for (const config of ["biome.jsonc", "package.json", ".gitignore"]) {
      cpSync(join(root, config), join(copy, config));
    }
    symlinkSync(join(root, "node_modules"), join(copy, "node_modules"));
    for (const manifest of workspaces) {
      mkdirSync(join(copy, dirname(manifest)), { recursive: true });
      cpSync(join(root, manifest), join(copy, manifest));
    }
    mkdirSync(join(copy, dirname(file)), { recursive: true });
    writeFileSync(join(copy, file), code);
  }

  categories = new Map();
  for (const { file, index, kind } of cases) {
    let output: string;
    try {
      output = execFileSync(
        join(root, "node_modules/.bin/biome"),
        ["lint", "--reporter=json", "."],
        {
          cwd: join(sandbox, kind, String(index)),
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        }
      );
    } catch (error) {
      // Biome exits 1 when it finds errors, with the report still on stdout.
      output = (error as { stdout: string }).stdout;
    }
    const report: {
      diagnostics: { category: string; location: { path: string } }[];
    } = JSON.parse(output);
    categories.set(
      sandboxFile(kind, index, file),
      report.diagnostics.map((diagnostic) => diagnostic.category)
    );
  }
});

afterAll(() => {
  rmSync(sandbox, { force: true, recursive: true });
});

test.each(rejected.map((fixture, index) => ({ ...fixture, index })))(
  "rejected: $name",
  ({ file, index, rule }) => {
    expect(categories.get(sandboxFile("no", index, file))).toContain(rule);
  }
);

test.each(allowed.map((fixture, index) => ({ ...fixture, index })))(
  "allowed: $name",
  ({ file, index }) => {
    const boundaryRules = [RESTRICTED_IMPORT, UNDECLARED, PROCESS_ENV, CONSOLE];
    expect(
      categories
        .get(sandboxFile("ok", index, file))
        ?.filter((category) => boundaryRules.includes(category))
    ).toEqual([]);
  }
);
