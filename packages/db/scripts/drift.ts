// Fails when the schema has changes that no migration carries, so a schema
// edit can't merge with only `db:push` behind it. It generates into a copy of
// migrations/, needs no database and leaves the checkout untouched.
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const copy = mkdtempSync(join(tmpdir(), "migrations-"));

const findProblem = () => {
  cpSync(join(root, "migrations"), copy, { recursive: true });
  const before = readdirSync(copy).length;
  try {
    execFileSync(
      join(root, "node_modules/.bin/drizzle-kit"),
      [
        "generate",
        "--dialect=postgresql",
        "--schema=./src/schema/index.ts",
        `--out=${copy}`,
      ],
      // No stdin: drizzle-kit asks whether a column was renamed, and that
      // question is itself a change without a migration.
      { cwd: root, stdio: "ignore", timeout: 60_000 }
    );
  } catch {
    return "drizzle-kit could not generate from the schema. Run `bun run db:generate` to see why.";
  }
  return readdirSync(copy).length === before
    ? undefined
    : "The schema has changes without a migration. Run `bun run db:generate` and commit what it writes.";
};

let problem: string | undefined;
try {
  problem = findProblem();
} finally {
  rmSync(copy, { force: true, recursive: true });
}
if (problem) {
  console.error(problem);
  process.exit(1);
}
