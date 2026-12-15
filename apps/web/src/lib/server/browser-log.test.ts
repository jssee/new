import { expect, test } from "bun:test";
import fc from "fast-check";
import { safeParse } from "valibot";
import { ClientEvent, isSameOrigin } from "./browser-log.ts";

const url = new URL("http://app.myapp.localhost/api/logs");

test.each([
  // Sec-Fetch-Site decides alone whenever the browser sends it.
  [{ "sec-fetch-site": "same-origin" }, true],
  [{ "sec-fetch-site": "same-site" }, false],
  [{ "sec-fetch-site": "cross-site" }, false],
  [{ "sec-fetch-site": "none" }, false],
  [
    { origin: "https://app.myapp.localhost", "sec-fetch-site": "cross-site" },
    false,
  ],
  [{ origin: "https://evil.example", "sec-fetch-site": "same-origin" }, true],
  // Origin: the host must match; the protocol may differ behind portless.
  [{ origin: "https://app.myapp.localhost" }, true],
  [{ origin: "http://app.myapp.localhost" }, true],
  [{ origin: "https://app.myapp.localhost:8443" }, false],
  [{ origin: "https://other.myapp.localhost" }, false],
  [{ origin: "https://evil.example" }, false],
  [{ origin: "null" }, false],
  // Neither header: not a browser.
  [{}, true],
] as [Record<string, string>, boolean][])(
  "isSameOrigin(%j) is %p",
  (headers, expected) => {
    expect(isSameOrigin(new Headers(headers), url)).toBe(expected);
  }
);

test("keeps evlog's wire format", () => {
  const event = {
    action: "save",
    error: { message: "boom", name: "TypeError", stack: "at x" },
    level: "error",
    message: "Save failed",
    path: "/notes",
    tag: "notes",
    timestamp: "2026-01-01T00:00:00.000Z",
  };
  expect(safeParse(ClientEvent, event)).toMatchObject({
    output: event,
    success: true,
  });
});

test("drops fields outside the wire format", () => {
  const result = safeParse(ClientEvent, {
    cookie: "session=1",
    level: "warn",
    timestamp: "t",
  });
  expect(result.output).toEqual({ level: "warn", timestamp: "t" });
});

test.each(["info", "debug", undefined])("rejects level %p", (level) => {
  expect(safeParse(ClientEvent, { level, timestamp: "t" }).success).toBe(false);
});

const LIMITS = {
  action: 200,
  message: 2000,
  path: 2000,
  tag: 200,
  timestamp: 64,
};
const ERROR_LIMITS = { message: 2000, name: 200, stack: 10_000 };

const strings = (limits: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(limits).map(([key, max]) => [
      key,
      fc.string({ maxLength: max * 2 }),
    ])
  );

test("never throws on arbitrary JSON, and an accepted event has only bounded known fields", () => {
  const known = fc.record(
    {
      ...strings(LIMITS),
      error: fc.record(strings(ERROR_LIMITS), { requiredKeys: [] }),
      level: fc.constantFrom("warn", "error", "fatal", "info"),
    },
    { requiredKeys: [] }
  );
  fc.assert(
    fc.property(fc.oneof(fc.jsonValue(), known), (body) => {
      const result = safeParse(ClientEvent, body);
      if (!result.success) {
        return;
      }
      const { error = {}, level, ...rest } = result.output;
      expect(["warn", "error", "fatal"]).toContain(level);
      for (const [fields, limits] of [
        [rest, LIMITS],
        [error, ERROR_LIMITS],
      ] as const) {
        for (const [key, value] of Object.entries(fields)) {
          expect(value.length).toBeLessThanOrEqual(
            limits[key as keyof typeof limits]
          );
        }
      }
    })
  );
});
