import { db } from "../../helpers/db";
import { loadAssessment } from "../../helpers/classAssessment";
import { loadLockReasons } from "../../helpers/classProgress";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./assessment_start_POST.schema";

// A student starts the exam: the clock starts now and the questions can be fetched. Only once per student.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const { post, assessment, access } = await loadAssessment(input.postId, actor);
    if (!access.isEnrolled) throw new HttpError(403, "Only students of this class can take its exams.");
    // the learning order: lesson, then classwork, then test, then homework (a student who already started is not locked out)
    const started = await db.selectFrom("classroomAttempts").select("id").where("assessmentId", "=", assessment.id).where("studentId", "=", actor.id).executeTakeFirst();
    if (!started) {
      const why = (await loadLockReasons(access.cls.id, actor.id, access.cls.subject)).get(post.id);
      if (why) throw new HttpError(403, why);
    }
    await db
      .insertInto("classroomAttempts")
      .values({ assessmentId: assessment.id, studentId: actor.id })
      .onConflict((oc) => oc.columns(["assessmentId", "studentId"]).doNothing())
      .execute();
    return { ok: true } satisfies OutputType;
  });
}
