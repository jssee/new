import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import {
  CreateNoteInput,
  HealthOutput,
  Note,
  NoteId,
  Notes,
} from "./schema.ts";

export const contract = {
  health: oc
    .meta(openapi({ method: "GET", path: "/health" }))
    .output(HealthOutput),
  // rename:start
  notes: {
    create: oc
      .meta(openapi({ method: "POST", path: "/notes" }))
      .input(CreateNoteInput)
      .output(Note),
    get: oc
      .meta(openapi({ method: "GET", path: "/notes/{id}" }))
      .input(NoteId)
      .output(Note),
    list: oc.meta(openapi({ method: "GET", path: "/notes" })).output(Notes),
  },
  // rename:end
};
