// The feature map: one flow per user-visible behavior. `bun run verify` runs
// them in a real browser against this checkout's dev server and saves what it
// saw to .evidence/<name>/.
//
// A flow drives the page and waits for what a user would see. `events` then
// checks the server's wide events for the flow's requests (see
// docs/OBSERVABILITY.md). Either one fails the flow by throwing.
import type { Page } from "playwright";

/** One request's wide event, as apps/web/.evlog/logs/ records it. */
export interface WideEvent {
  level: string;
  method: string;
  operation?: string;
  path: string;
  status: number;
  [field: string]: unknown;
}

export interface Flow {
  /** What the flow proves, in one line. `bun run verify --list` prints it. */
  about: string;
  events?: (events: WideEvent[]) => void;
  run: (page: Page) => Promise<void>;
}

/** Throws unless some event has every field of `expected`. */
export const expectEvent = (
  events: WideEvent[],
  expected: Partial<WideEvent>
) => {
  const found = events.some((event) =>
    Object.entries(expected).every(([key, value]) => event[key] === value)
  );
  if (!found) {
    throw new Error(`No event matches ${JSON.stringify(expected)}`);
  }
};

// rename:start
const NOTE_URL = /\/notes\/[0-9a-f-]{36}$/u;
// rename:end

export const flows: Record<string, Flow> = {
  home: {
    about: "The home page calls the health procedure and shows its answer.",
    events: (events) => {
      expectEvent(events, { level: "info", operation: "health" });
    },
    run: async (page) => {
      await page.goto("/");
      await page.getByText("API: OK").waitFor();
    },
  },
  // rename:start
  notes: {
    about:
      "A note can be added, appears in the list and opens on its own page.",
    events: (events) => {
      expectEvent(events, { level: "info", operation: "notes.create" });
      expectEvent(events, { level: "info", operation: "notes.get" });
    },
    run: async (page) => {
      const body = `Verify ${new Date().toISOString()}`;
      await page.goto("/notes");
      await page.getByLabel("New note").fill(body);
      await page.getByRole("button", { name: "Add" }).click();
      await page.getByRole("link", { name: body }).click();
      await page.waitForURL(NOTE_URL);
      await page.getByText(body).waitFor();
    },
  },
  "notes-empty": {
    about: "An empty note is refused with a message beside the field.",
    run: async (page) => {
      await page.goto("/notes");
      await page.getByRole("button", { name: "Add" }).click();
      await page.getByText("Write something first.").waitFor();
    },
  },
  "notes-missing": {
    about:
      "A note that doesn't exist says so, and the server logs a 404 at warn.",
    events: (events) => {
      expectEvent(events, { level: "warn", operation: "notes.get" });
    },
    run: async (page) => {
      await page.goto("/notes/00000000-0000-4000-8000-000000000000");
      await page.getByText("This note doesn't exist.").waitFor();
    },
  },
  // rename:end
};
