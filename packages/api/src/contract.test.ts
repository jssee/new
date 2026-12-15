import { expect, test } from "bun:test";
import { getOpenAPIMeta } from "@orpc/openapi";
import { walkProcedureContractsSync } from "@orpc/server";
import { contract } from "./contract.ts";

// /api/logs is the web app's browser-log endpoint and shadows the API.
const LOGS_PATH = /^\/logs(?:\/|$)/u;

const procedures: {
  name: string;
  openapi: ReturnType<typeof getOpenAPIMeta>;
  outputs: number;
}[] = [];
walkProcedureContractsSync(contract, (procedure, path) => {
  procedures.push({
    name: path.join("."),
    openapi: getOpenAPIMeta(procedure),
    outputs: procedure["~orpc"].outputSchemas?.length ?? 0,
  });
});

test("the contract has procedures", () => {
  expect(procedures).not.toBeEmpty();
});

test.each(procedures)(
  "$name declares its HTTP method and path",
  ({ openapi }) => {
    // Without them oRPC falls back to POST and a path made from the name, so
    // renaming a procedure would silently move its URL.
    expect(openapi?.method).toBeString();
    expect(openapi?.path).toStartWith("/");
  }
);

test.each(procedures)("$name declares its output", ({ outputs }) => {
  // Without an output schema, whatever the handler returns reaches the caller,
  // including columns added to a row later.
  expect(outputs).toBeGreaterThan(0);
});

test.each(procedures)("$name stays off /logs", ({ openapi }) => {
  expect(openapi?.path).not.toMatch(LOGS_PATH);
});
