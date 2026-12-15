// Runs the flows in flows.ts against this checkout and saves the evidence.
//
//   bun run verify            every flow
//   bun run verify <name>...  the named flows
//   bun run verify --list     the flows and what each proves
//
// It starts its own dev server on a free port, so it never collides with a
// running `bun run dev` or another checkout. Per flow, .evidence/<name>/ gets:
//
//   page.png       the page as the flow left it
//   requests.txt   the pages and data the browser requested, with each status
//   console.txt    the browser's console and uncaught errors
//   events.jsonl   the server's wide events for those requests
//
// and .evidence/server.log the dev server's output.
import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import type { Browser } from "playwright";
import { chromium } from "playwright";
import type { Flow, WideEvent } from "./flows.ts";
import { flows } from "./flows.ts";

const root = join(import.meta.dirname, "..");
const web = join(root, "apps/web");
const evidence = join(root, ".evidence");
const eventLogs = join(web, ".evlog/logs");

const STARTUP_TIMEOUT_MS = 60_000;
const FLOW_TIMEOUT_MS = 10_000;
const EVENTS_TIMEOUT_MS = 3000;
const POLL_MS = 100;
const DATA_REQUESTS = new Set(["document", "fetch", "xhr"]);

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Retries `attempt` until it returns something or `timeoutMs` runs out. */
const poll = async <T>(
  attempt: () => T | undefined | Promise<T | undefined>,
  timeoutMs: number
): Promise<T | undefined> => {
  const deadline = Date.now() + timeoutMs;
  const next = async (): Promise<T | undefined> => {
    const result = await attempt();
    if (result !== undefined || Date.now() >= deadline) {
      return result;
    }
    await sleep(POLL_MS);
    return next();
  };
  return await next();
};

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") {
          resolve(address.port);
        } else {
          reject(new Error("Could not find a free port."));
        }
      });
    });
  });

const startServer = async () => {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  // Its own process group, so stopping it also stops Vite under `bun run`.
  const child = spawn(
    "bun",
    [
      "run",
      "dev:vite",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--strictPort",
    ],
    { cwd: web, detached: true, stdio: ["ignore", "pipe", "pipe"] }
  );
  const log = createWriteStream(join(evidence, "server.log"));
  child.stdout?.pipe(log);
  child.stderr?.pipe(log);

  const ready = await poll(async () => {
    if (child.exitCode !== null) {
      return false;
    }
    const ok = await fetch(url).then(
      (response) => response.ok,
      () => false
    );
    return ok ? true : undefined;
  }, STARTUP_TIMEOUT_MS);
  if (!ready) {
    stopServer(child);
    throw new Error(
      "The dev server did not start. See .evidence/server.log; run `bun run setup` if this checkout is new."
    );
  }
  return { child, url };
};

const stopServer = (child: ChildProcess) => {
  if (child.pid !== undefined && child.exitCode === null) {
    process.kill(-child.pid, "SIGTERM");
  }
};

// evlog writes one JSON line per request, in files named by date. The flow's
// browser sends its own x-request-id, which evlog records as `requestId`.
const eventsFor = (requestId: string): WideEvent[] =>
  existsSync(eventLogs)
    ? readdirSync(eventLogs)
        .filter((file) => file.endsWith(".jsonl"))
        .flatMap((file) =>
          readFileSync(join(eventLogs, file), "utf8").split("\n")
        )
        .filter((line) => line.includes(requestId))
        .map((line) => JSON.parse(line) as WideEvent)
        .filter((event) => event.requestId === requestId)
    : [];

// The server writes an event after it has sent the response, so the events
// can trail the page by a moment. Returns why the flow's check still fails.
const eventsFailure = (flow: Flow, requestId: string) =>
  poll(() => {
    try {
      flow.events?.(eventsFor(requestId));
    } catch (error) {
      return error;
    }
  }, EVENTS_TIMEOUT_MS);

const runFlow = async (
  name: string,
  flow: Flow,
  browser: Browser,
  baseURL: string
) => {
  const dir = join(evidence, name);
  mkdirSync(dir, { recursive: true });
  const requestId = `verify-${name}-${randomUUID()}`;
  const context = await browser.newContext({
    baseURL,
    extraHTTPHeaders: { "x-request-id": requestId },
  });
  context.setDefaultTimeout(FLOW_TIMEOUT_MS);
  const page = await context.newPage();

  const requests: string[] = [];
  const consoleLines: string[] = [];
  const pageErrors: string[] = [];
  page.on("response", (response) => {
    // Pages and data only; in development the modules Vite serves drown them.
    if (!DATA_REQUESTS.has(response.request().resourceType())) {
      return;
    }
    const { pathname, search } = new URL(response.url());
    requests.push(
      `${response.status()} ${response.request().method()} ${pathname}${search}`
    );
  });
  page.on("console", (message) => {
    consoleLines.push(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.stack ?? error.message);
  });

  let failure: unknown;
  try {
    await flow.run(page);
  } catch (error) {
    failure = error;
  }
  failure ??= await eventsFailure(flow, requestId);
  if (failure === undefined && pageErrors.length > 0) {
    failure = new Error(`The page threw: ${pageErrors[0]}`);
  }

  await page.screenshot({ fullPage: true, path: join(dir, "page.png") });
  await context.close();
  writeFileSync(join(dir, "requests.txt"), lines(requests));
  writeFileSync(
    join(dir, "console.txt"),
    lines([...consoleLines, ...pageErrors.map((error) => `uncaught: ${error}`)])
  );
  writeFileSync(
    join(dir, "events.jsonl"),
    lines(eventsFor(requestId).map((event) => JSON.stringify(event)))
  );
  return failure;
};

const lines = (items: string[]) => items.map((item) => `${item}\n`).join("");

const say = (message: string) => process.stdout.write(`${message}\n`);

const names = process.argv.slice(2);
if (names.includes("--list")) {
  for (const [name, flow] of Object.entries(flows)) {
    say(`${name}\t${flow.about}`);
  }
  process.exit(0);
}
const unknown = names.filter((name) => !(name in flows));
if (unknown.length > 0) {
  say(`Unknown flow: ${unknown.join(", ")}. Try \`bun run verify --list\`.`);
  process.exit(2);
}
const selected = Object.entries(flows).filter(
  ([name]) => names.length === 0 || names.includes(name)
);

rmSync(evidence, { force: true, recursive: true });
mkdirSync(evidence, { recursive: true });
const dev = await startServer();
let failed = 0;
try {
  const browser = await chromium.launch();
  // One at a time: flows share this checkout's database.
  await selected.reduce(async (previous, [name, flow]) => {
    await previous;
    const failure = await runFlow(name, flow, browser, dev.url);
    if (failure === undefined) {
      say(`pass  ${name}  .evidence/${name}/`);
    } else {
      failed += 1;
      const reason = failure instanceof Error ? failure.message : failure;
      say(`FAIL  ${name}  .evidence/${name}/\n      ${reason}`);
    }
  }, Promise.resolve());
  await browser.close();
} finally {
  stopServer(dev.child);
}
process.exit(failed === 0 ? 0 : 1);
