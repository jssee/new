import { defineEvlog } from "evlog";
import { createFsDrain } from "evlog/fs";
import { dev } from "$app/env";

// Every evlog option (sampling, enrich, drain) lives here; hooks.server.ts
// hands it to both the logger and the request hooks. Events always print to
// the console, which Vercel captures. There is no production drain until the
// project picks a backend. In development they also land in .evlog/logs/ as
// JSON lines, so a person or an agent can query what a request did.
export default defineEvlog({
  drain: dev ? createFsDrain() : undefined,
  service: "myapp-web",
});
