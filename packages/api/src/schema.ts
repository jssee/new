import {
  array,
  isoTimestamp,
  literal,
  maxLength,
  minLength,
  object,
  pipe,
  string,
  trim,
  uuid,
} from "valibot";

// Public input and output shapes. They are the API's contract with callers, so
// they never reuse Drizzle row types: a schema change must not change the API.

export const HealthOutput = literal("OK");

// rename:start
export const Note = object({
  body: string(),
  createdAt: pipe(string(), isoTimestamp()),
  id: pipe(string(), uuid()),
});

export const Notes = array(Note);

export const NoteId = object({ id: pipe(string(), uuid()) });

export const CreateNoteInput = object({
  body: pipe(
    string(),
    trim(),
    minLength(1, "Write something first."),
    maxLength(2000, "Keep it under 2,000 characters.")
  ),
});
// rename:end
