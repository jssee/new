import type { Db } from "@myapp/db";
import { notes } from "@myapp/db/schema";
import { implement, ORPCError } from "@orpc/server";
import { desc, eq } from "drizzle-orm";
import type { EvlogOrpcContext } from "evlog/orpc";
import { contract } from "./contract.ts";
import { logging } from "./middleware/logging.ts";

/** What every procedure receives. The web app builds it once per request. */
export type Context = EvlogOrpcContext & { db: Db };

const os = implement(contract).$context<Context>();

// rename:start
// A row is not the API's shape: pick each public field, so a new column stays
// private until someone adds it here and to the `Note` schema.
const toNote = (row: typeof notes.$inferSelect) => ({
  body: row.body,
  createdAt: row.createdAt.toISOString(),
  id: row.id,
});
// rename:end

// Logging is applied here, once, at the router. Applying it to a procedure as
// well would make oRPC run it twice.
export const router = os.use(logging).router({
  health: os.health.handler(() => "OK" as const),
  // rename:start
  notes: {
    create: os.notes.create.handler(async ({ context, input }) => {
      const [row] = await context.db
        .insert(notes)
        .values({ body: input.body })
        .returning();
      if (!row) {
        throw new Error("The insert returned no row.");
      }
      context.log.set({ note: { id: row.id } });
      return toNote(row);
    }),
    get: os.notes.get.handler(async ({ context, input }) => {
      context.log.set({ note: { id: input.id } });
      const [row] = await context.db
        .select()
        .from(notes)
        .where(eq(notes.id, input.id));
      if (!row) {
        throw new ORPCError("NOT_FOUND", { message: "No such note." });
      }
      return toNote(row);
    }),
    list: os.notes.list.handler(async ({ context }) => {
      const rows = await context.db
        .select()
        .from(notes)
        .orderBy(desc(notes.createdAt));
      return rows.map(toNote);
    }),
  },
  // rename:end
});
