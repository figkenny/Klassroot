import { publish } from "@floot/realtime";
import { db } from "../../helpers/db";
import { isPastDeadline, loadAssessment } from "../../helpers/classAssessment";
import { markAttempt, percentOf } from "../../helpers/classroomLessons";
import { HttpError } from "../../helpers/HttpError";
import { jsonValue } from "../../helpers/jsonColumn";
import { notify } from "../../helpers/notify";
import { channels } from "../../helpers/realtimeChannels";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./assessment_submit_POST.schema";

// The server marks the exam the moment it is handed in. Answers that arrive after the time limit (plus a short grace
// for slow connections) are ignored.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const { assessment, access, questions, post } = await loadAssessment(input.postId, actor);
    if (!access.isEnrolled) throw new HttpError(403, "Only students of this class can take its exams.");
    const attempt = await db
      .selectFrom("classroomAttempts")
      .select(["id", "startedAt", "submittedAt"])
      .where("assessmentId", "=", assessment.id)
      .where("studentId", "=", actor.id)
      .executeTakeFirst();
    if (!attempt) throw new HttpError(400, "Start the exam first.");
    if (attempt.submittedAt) throw new HttpError(409, "You have already handed this in.");

    const late = isPastDeadline(attempt.startedAt, assessment.timeLimitMinutes);
    const answers = late ? {} : input.answers;
    const marked = markAttempt(
      questions.map((q) => ({ id: q.id, correctIndex: q.correctIndex, marks: q.marks })),
      answers
    );
    // only the questions of this exam are kept
    const clean: Record<string, number> = {};
    for (const it of marked.items) if (it.chosen !== null) clean[String(it.questionId)] = it.chosen;

    const saved = await db
      .updateTable("classroomAttempts")
      .set({ submittedAt: new Date(), score: marked.score, total: marked.total, answers: jsonValue(clean) })
      .where("id", "=", attempt.id)
      .where("submittedAt", "is", null)
      .returning("id")
      .executeTakeFirst();
    if (!saved) throw new HttpError(409, "You have already handed this in.");

    const pct = percentOf(marked.score, marked.total);
    await notify(access.cls.tutorId, {
      type: "class_exam",
      title: `${actor.displayName} handed in ${post.title || "an exam"}`.slice(0, 100),
      body: `${marked.score}/${marked.total} (${pct}%)`,
      link: "/dashboard",
    });
    const pushed = await publish(channels.classroom(access.cls.id), { kind: "board" });
    if (!pushed.ok) console.error("board publish failed", pushed.error);
    return { score: marked.score, total: marked.total, percent: pct, late } satisfies OutputType;
  });
}
