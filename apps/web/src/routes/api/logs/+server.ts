import { safeParse } from "valibot";
import { ClientEvent, isSameOrigin } from "#lib/server/browser-log.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ locals, request, url }) => {
  if (!isSameOrigin(request.headers, url)) {
    return new Response(null, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => undefined);
  const result = safeParse(ClientEvent, body);
  if (!result.success) {
    locals.log.setLevel("warn");
    locals.log.set({
      client: { outcome: "rejected", reasonCode: "invalid_payload" },
    });
    return new Response(null, { status: 400 });
  }

  const { level, ...client } = result.output;
  locals.log.setLevel(level);
  locals.log.set({ client, source: "browser" });
  return new Response(null, { status: 204 });
};
