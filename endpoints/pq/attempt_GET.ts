import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { secondsLeft, withinTime, type AttemptScore, type PqBody, type PqMode } from "../../helpers/pastQuestions";
import { cleanAnswers, finalizeAttempt, idList, loadAttemptQuestions, optionsOf } from "../../helpers/pqAttempt";
import { requirePqSubscription } from "../../helpers/pqAccess";
import type { PqAttemptView } from "../../helpers/pqTypes";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./attempt_GET.schema";

// One attempt. While it is running the student gets the questions only. The correct answers and the reasons are sent
// only after it is submitted (or its time ran out).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    let a = await db.selectFrom("pqAttempts").selectAll().where("id", "=", input.id).where("userId", "=", actor.id).executeTakeFirst();
    if (!a) throw new HttpError(404, "Attempt not found");

    // an attempt whose time is long gone is marked with the answers saved so far
    if (!a.submittedAt && !withinTime(a.startedAt, a.limitSeconds)) {
      await finalizeAttempt(db, a, cleanAnswers(a.answers, a.total));
      a = await db.selectFrom("pqAttempts").selectAll().where("id", "=", input.id).executeTakeFirstOrThrow();
    }
    const submitted = a.submittedAt !== null;
    if (!submitted) await requirePqSubscription(db, actor);

    const qs = await loadAttemptQuestions(db, idList(a.questionIds));
    const view: PqAttemptView = {
      id: a.id,
      body: a.body as PqBody,
      mode: a.mode as PqMode,
      subjects: Array.isArray(a.subjects) ? (a.subjects as unknown[]).filter((s): s is string => typeof s === "string") : [],
      startedAt: new Date(a.startedAt).toISOString(),
      limitSeconds: a.limitSeconds,
      secondsLeft: submitted ? null : secondsLeft(a.startedAt, a.limitSeconds),
      submitted,
      answers: cleanAnswers(a.answers, qs.length),
      questions: qs.map((q) => ({
        id: q.id,
        subject: q.subject,
        year: q.year,
        question: q.question,
        options: optionsOf(q.options),
        ...(submitted ? { correctIndex: q.correctIndex, explanation: q.explanation } : {}),
      })),
      score: submitted ? ((a.result as unknown as AttemptScore | null) ?? null) : null,
    };
    return view satisfies OutputType;
  });
}
