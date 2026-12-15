// Renames the project from the `myapp` placeholder, removes the notes example
// and the rename instructions, then deletes itself.
//
//   bun scripts/rename.ts <name>
//
// Every name derived from the project name (database prefix, Compose project,
// dev URL, service names) either contains it verbatim or is computed from the
// root package.json, so replacing the placeholder everywhere is enough.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PLACEHOLDER = "myapp";
// Strict kebab-case: valid as a hostname label, an npm scope and a Compose
// project name. The group doesn't capture, which Ultracite requires.
const VALID_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
// Whole lines, from one that holds the start marker through the next that
// holds the end marker, in any comment syntax. They wrap the rename
// instructions and each piece of the notes example that sits in a shared file.
const RENAME_BLOCK = /^[^\n]*rename:start[^\n]*\n.*?rename:end[^\n]*\n/gmsu;
const BLANK_LINES = /\n{3,}/gu;
const ONLY_COMMENTS = /^(?:\s*\/\/[^\n]*\n)*\s*$/u;
// The rest of the notes example: files of its own, and every migration.
const EXAMPLE_PATHS = [
  "apps/web/src/lib/notes.remote.ts",
  "apps/web/src/routes/notes",
  "packages/db/migrations",
];
const EMPTY_JOURNAL = '{"version":"7","dialect":"postgresql","entries":[]}';
const SELF = "scripts/rename.ts";

const [, , name] = process.argv;
if (!(name && VALID_NAME.test(name))) {
  throw new Error(
    "Usage: bun scripts/rename.ts <name>, where <name> is kebab-case, such as my-project."
  );
}

const root = fileURLToPath(new URL("..", import.meta.url));

const tracked = execFileSync("git", ["ls-files", "-z"], {
  cwd: root,
  encoding: "utf8",
})
  .split("\0")
  .filter(
    (file) =>
      file &&
      file !== SELF &&
      !EXAMPLE_PATHS.some(
        (path) => file === path || file.startsWith(`${path}/`)
      )
  );

for (const path of EXAMPLE_PATHS) {
  rmSync(join(root, path), { force: true, recursive: true });
}
mkdirSync(join(root, "packages/db/migrations/meta"), { recursive: true });
writeFileSync(
  join(root, "packages/db/migrations/meta/_journal.json"),
  EMPTY_JOURNAL
);

for (const file of tracked) {
  const path = join(root, file);
  const text = readFileSync(path, "utf8");
  const withoutBlocks = text.replace(RENAME_BLOCK, "");
  // A module left with only comments still has to be a module.
  const stripped =
    file.endsWith(".ts") && ONLY_COMMENTS.test(withoutBlocks)
      ? `${withoutBlocks}export {};\n`
      : withoutBlocks;
  // Markdown has no formatter to close the gap a removed block leaves.
  const renamed = (
    file.endsWith(".md") ? stripped.replace(BLANK_LINES, "\n\n") : stripped
  ).replaceAll(PLACEHOLDER, name);
  if (renamed !== text) {
    writeFileSync(path, renamed);
  }
}

rmSync(fileURLToPath(import.meta.url));

// The lockfile names the workspaces, and the new scope can sort imports
// differently.
execFileSync("bun", ["install"], { cwd: root, stdio: "inherit" });
execFileSync("bun", ["run", "fix"], { cwd: root, stdio: "inherit" });

console.log(
  `Renamed ${PLACEHOLDER} to ${name}. Review the diff and commit it.`
);
