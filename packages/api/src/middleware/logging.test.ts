import { expect, test } from "bun:test";
import { createRouterClient, ORPCError, os } from "@orpc/server";
import { createLogger } from "evlog";
import type { EvlogOrpcContext } from "evlog/orpc";
import { logging } from "./logging.ts";

const base = os.$context<EvlogOrpcContext>();
const router = base.use(logging).router({
  broken: base.handler(() => {
    throw new Error("boom");
  }),
  missing: base.handler(() => {
    throw new ORPCError("NOT_FOUND", { message: "No such thing" });
  }),
  nested: { ok: base.handler(() => "OK") },
});

const call = () => {
  const log = createLogger();
  return { client: createRouterClient(router, { context: { log } }), log };
};

test("names the procedure on the event", async () => {
  const { client, log } = call();
  await client.nested.ok();
  expect(log.getContext()).toMatchObject({ operation: "nested.ok" });
  expect(log.getContext()).not.toHaveProperty("error");
});

test("records an expected error apart from `error`, and rethrows it", async () => {
  const { client, log } = call();
  await expect(client.missing()).rejects.toMatchObject({ code: "NOT_FOUND" });
  const event = log.getContext();
  expect(event).toMatchObject({
    expectedError: { code: "NOT_FOUND", status: 404 },
    operation: "missing",
  });
  expect(event).not.toHaveProperty("error");
});

test("records an unexpected error under `error`, and rethrows it", async () => {
  const { client, log } = call();
  await expect(client.broken()).rejects.toThrow("boom");
  expect(log.getContext()).toMatchObject({
    error: { message: "boom" },
    operation: "broken",
  });
  expect(log.getContext()).not.toHaveProperty("expectedError");
});
