import { nanoid } from "nanoid";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./import_POST.schema";

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

// One person per line: "Name, email" or just "email" (comma, semicolon or tab separated).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const lines = input.text.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length > 2000) throw new HttpError(400, "Import at most 2000 people at a time");

    let invalid = 0;
    const wanted = new Map<string, string>();
    for (const line of lines) {
      const parts = line.split(/[,;\t]/).map((p) => p.trim()).filter(Boolean);
      const email = parts.find((p) => EMAIL.test(p))?.toLowerCase();
      if (!email) {
        invalid++;
        continue;
      }
      const name = parts.find((p) => p.toLowerCase() !== email) ?? email.split("@")[0];
      if (!wanted.has(email)) wanted.set(email, name.slice(0, 80));
    }

    const emails = [...wanted.keys()];
    if (emails.length === 0) return { created: 0, skipped: 0, invalid } satisfies OutputType;

    const [users, invites] = await Promise.all([
      db.selectFrom("users").select("email").where("email", "in", emails).execute(),
      db.selectFrom("invites").select("email").where("email", "in", emails).execute(),
    ]);
    const taken = new Set([...users, ...invites].map((r) => r.email.toLowerCase()));
    const fresh = emails.filter((e) => !taken.has(e));

    if (fresh.length > 0) {
      await db
        .insertInto("invites")
        .values(fresh.map((email) => ({ email, displayName: wanted.get(email)!, token: nanoid(24) })))
        .execute();
    }
    return { created: fresh.length, skipped: emails.length - fresh.length, invalid } satisfies OutputType;
  });
}