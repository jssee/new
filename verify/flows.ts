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
};
