// Export every table and relation from here; drizzle-kit and createDb read this file.
// rename:start
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const notes = pgTable("notes", {
  id: uuid().primaryKey().defaultRandom(),
  body: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
// rename:end
