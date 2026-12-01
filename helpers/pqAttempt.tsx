import type { Kysely } from "kysely";
import type { DB } from "./schema";
import { scoreAttempt, type AttemptScore } from "./pastQuestions";

// Backend only. Reads/writes attempt data safely.
export const cleanAnswers = (raw: unknown, total: number): (number | null)[] => {
  const out: (number | null)[] = [];
  const list = Array.isArray(raw) ? raw : [];
  for (let i = 0; i < total; i++) {
    const v = list[i];
    out.push(typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 4 ? v : null);
  }
  return out;
};

export const idList = (raw: unknown): number[] => (Array.isArray(raw) ? raw.filter((n): n is number => typeof n === "number" && Number.isInteger(n)) : []);

// Loads the questions of an attempt in the order they were set
export async function loadAttemptQuestions(conn: Pick<Kysely<DB>, "selectFrom">, ids: number[]) {
  if (ids.length === 0) return [];
  const rows = await conn
    .selectFrom("pqQuestions")
    .select(["id", "subject", "year", "question", "options", "correctIndex", "explanation"])
    .where("id", "in", ids)
    .execute();
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is NonNullable<typeof r> => !!r);
}

export const optionsOf = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((o): o is string => typeof o === "string") : []);

// Marks an attempt and stores the result. Safe to call once; the caller checks it was not submitted yet.
export async function finalizeAttempt(
  conn: Pick<Kysely<DB>, "selectFrom" | "updateTable">,
  attempt: { id: number; body: string; questionIds: unknown },
  answers: (number | null)[]
): Promise<AttemptScore> {
  const qs = await loadAttemptQuestions(conn, idList(attempt.questionIds));
  const score = scoreAttempt(qs.map((q) => ({ subject: q.subject, correctIndex: q.correctIndex })), answers, attempt.body);
  await conn
    .updateTable("pqAttempts")
    .set({ answers: JSON.stringify(answers), submittedAt: new Date(), correct: score.correct, result: JSON.stringify(score) })
    .where("id", "=", attempt.id)
    .execute();
  return score;
}
