import { sql } from "kysely";
import { db } from "../../helpers/db";
import type { PqBody } from "../../helpers/pastQuestions";
import { optionsOf } from "../../helpers/pqAttempt";
import type { PqBankItem } from "../../helpers/pqTypes";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./pq_questions_GET.schema";

// The question bank, newest first (the latest 100 matching).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    let qb = db.selectFrom("pqQuestions").selectAll();
    if (input.body !== "all") qb = qb.where("body", "=", input.body);
    if (input.subject) qb = qb.where("subject", "=", input.subject);
    if (input.status !== "all") qb = qb.where("status", "=", input.status);
    if (input.q) {
      const like = `%${input.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      qb = qb.where(sql<boolean>`(question ilike ${like} or topic ilike ${like})`);
    }
    const [rows, count] = await Promise.all([
      qb.orderBy("id", "desc").limit(100).execute(),
      db.selectFrom("pqQuestions").select(sql<number>`count(*)::int`.as("n")).executeTakeFirstOrThrow(),
    ]);
    return {
      items: rows.map(
        (r): PqBankItem => ({
          id: r.id,
          body: r.body as PqBody,
          subject: r.subject,
          year: r.year,
          topic: r.topic,
          school: r.school,
          question: r.question,
          options: optionsOf(r.options),
          correctIndex: r.correctIndex,
          explanation: r.explanation,
          status: r.status === "draft" ? "draft" : "published",
        })
      ),
      total: count.n,
    } satisfies OutputType;
  });
}
