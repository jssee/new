import { CreateNoteInput, NoteId } from "@myapp/api/schema";
import { api } from "#lib/server/api.ts";
import { form, query } from "$app/server";

export const listNotes = query(() => api.notes.list());

export const getNote = query(NoteId, (input) => api.notes.get(input));

export const createNote = form(CreateNoteInput, async (input) => {
  await api.notes.create(input);
  // Sends the new list back with this response, saving a second request.
  await listNotes().refresh();
});
