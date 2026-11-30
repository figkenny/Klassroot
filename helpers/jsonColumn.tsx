import { sql, type RawBuilder } from "kysely";

// Backend only. Reading and writing JSON columns safely.
//
// The database driver turns a JS string into a JSON *string* when it is sent to a jsonb column, so
// JSON.stringify(array) used to be stored as a quoted string instead of a real array (which made the exam page
// crash). `jsonValue` sends the text through a text cast so it is stored as a proper JSON array/object, and
// `jsonArray` reads either form, so older rows and new rows both work.
export const jsonValue = (value: unknown): RawBuilder<never> => sql<never>`${JSON.stringify(value)}::text::jsonb`;

export function jsonArray<T>(v: unknown): T[] {
  let x: unknown = v;
  for (let i = 0; i < 2 && typeof x === "string"; i++) {
    try {
      x = JSON.parse(x);
    } catch {
      return [];
    }
  }
  return Array.isArray(x) ? (x as T[]) : [];
}