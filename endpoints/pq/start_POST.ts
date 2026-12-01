import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { MIN_QUESTIONS_FOR_ATTEMPT, bodyLabel, checkMockSubjects, mockPlan, practiceMinutes } from "../../helpers/pastQuestions";
import { requirePqSubscription } from "../../helpers/pqAccess";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./start_POST.schema";

// Sets an attempt: picks random published questions for the chosen exam body and subjects. The answers stay on the server.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requirePqSubscription(db, actor);

    let perSubject: number;
    let limitSeconds: number | null;
    if (input.mode === "mock") {
      const problem = checkMockSubjects(input.body, input.subjects);
      if (problem) throw new HttpError(400, problem);
      const plan = mockPlan(input.body, input.subjects.length);
      perSubject = plan.perSubject;
      limitSeconds = plan.minutes * 60;
    } else {
      if (input.subjects.length !== 1) throw new HttpError(400, "Practice is one subject at a time.");
      perSubject = input.count;
      limitSeconds = input.timed ? practiceMinutes(input.count) * 60 : null;
    }

    const ids: number[] = [];
    let used = 0;
    for (const subject of input.subjects) {
      let qb = db
        .selectFrom("pqQuestions")
        .select("id")
        .where("body", "=", input.body)
        .where("subject", "=", subject)
        .where("status", "=", "published");
      if (input.year) qb = qb.where("year", "=", input.year);
      const rows = await qb.orderBy(sql`random()`).limit(perSubject).execute();
      if (rows.length < MIN_QUESTIONS_FOR_ATTEMPT) {
        throw new HttpError(
          400,
          `There aren't enough ${subject} questions for ${bodyLabel(input.body)}${input.year ? ` ${input.year}` : ""} yet. Try another subject${input.year ? " or all years" : ""}.`
        );
      }
      ids.push(...rows.map((r) => r.id));
      used += rows.length;
    }

    const row = await db
      .insertInto("pqAttempts")
      .values({
        userId: actor.id,
        body: input.body,
        mode: input.mode,
        subjects: JSON.stringify(input.subjects),
        year: input.year ?? null,
        questionIds: JSON.stringify(ids),
        answers: JSON.stringify([]),
        limitSeconds,
        total: used,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { attemptId: row.id } satisfies OutputType;
  });
}
