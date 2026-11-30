import { db } from "../../helpers/db";
import { loadExamContext } from "../../helpers/courseExamAccess";
import { HttpError } from "../../helpers/HttpError";
import { jsonArray, jsonValue } from "../../helpers/jsonColumn";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./exam_start_POST.schema";

const shuffle = <T,>(a: T[]): T[] => {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

// Starts (or resumes) an exam attempt. Correct answers are never sent to the browser.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const ctx = await loadExamContext(input.courseId, actor.id);
    if (!ctx.allLessonsDone) throw new HttpError(400, "Finish all the lessons before taking the exam.");
    if (ctx.examFeeKobo > 0 && !ctx.examPaid) throw new HttpError(400, "Pay the exam fee first.");

    const attempts = await db
      .selectFrom("examAttempts")
      .select(["id", "questionIds", "startedAt", "submittedAt", "passed"])
      .where("enrollmentId", "=", ctx.enrollmentId)
      .orderBy("id", "desc")
      .execute();
    if (attempts.some((a) => a.passed === true)) throw new HttpError(400, "You've already passed this exam.");

    const limitMs = ctx.examMinutes * 60_000;
    const open = attempts.find((a) => a.submittedAt === null);
    let attemptId: number;
    let questionIds: number[];
    let startedAt: Date;

    if (open && Date.now() < new Date(open.startedAt).getTime() + limitMs) {
      // resume the running attempt (cannot be used to re-roll the questions)
      attemptId = open.id;
      questionIds = jsonArray<number>(open.questionIds);
      startedAt = new Date(open.startedAt);
    } else {
      if (open) {
        // an abandoned attempt that ran out of time counts as a failed attempt
        await db
          .updateTable("examAttempts")
          .set({ submittedAt: new Date(), scorePercent: 0, passed: false })
          .where("id", "=", open.id)
          .execute();
      }
      const used = attempts.length;
      if (used >= ctx.maxAttempts) throw new HttpError(400, "You've used all your attempts for this exam.");
      const all = await db.selectFrom("courseQuestions").select("id").where("courseId", "=", input.courseId).execute();
      questionIds = shuffle(all.map((q) => q.id));
      startedAt = new Date();
      const row = await db
        .insertInto("examAttempts")
        .values({ enrollmentId: ctx.enrollmentId, questionIds: jsonValue(questionIds), startedAt })
        .returning("id")
        .executeTakeFirstOrThrow();
      attemptId = row.id;
    }

    if (questionIds.length === 0) throw new HttpError(400, "This exam has no questions yet. Please contact the tutor.");
    const rows = await db
      .selectFrom("courseQuestions")
      .select(["id", "question", "options"])
      .where("id", "in", questionIds)
      .execute();
    const byId = new Map(rows.map((r) => [r.id, r]));
    return {
      attemptId,
      endsAt: new Date(startedAt.getTime() + limitMs).toISOString(),
      minutes: ctx.examMinutes,
      questions: questionIds
        .map((id) => byId.get(id))
        .filter((q): q is NonNullable<typeof q> => !!q)
        .map((q) => ({ id: q.id, question: q.question, options: jsonArray<string>(q.options) })),
    } satisfies OutputType;
  });
}