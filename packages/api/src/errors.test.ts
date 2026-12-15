import { expect, test } from "bun:test";
import { ORPCError } from "@orpc/server";
import { expectedError } from "./errors.ts";

test.each([
  ["BAD_REQUEST", 400],
  ["UNAUTHORIZED", 401],
  ["FORBIDDEN", 403],
  ["NOT_FOUND", 404],
  ["CONFLICT", 409],
] as const)("%s is expected, with status %i", (code, status) => {
  expect(expectedError(new ORPCError(code, { message: "why" }))).toEqual({
    code,
    message: "why",
    status,
  });
});

test.each([
  ["a 5xx code", new ORPCError("INTERNAL_SERVER_ERROR")],
  ["a code oRPC doesn't know", new ORPCError("OUT_OF_STOCK")],
  ["a plain Error", new Error("boom")],
  ["a thrown string", "boom"],
])("%s is unexpected", (_name, error) => {
  expect(expectedError(error)).toBeUndefined();
});
