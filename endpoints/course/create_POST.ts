import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { jsonValue } from "../../helpers/jsonColumn";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { isApprovedTutor } from "../../helpers/tutorAccess";
import { assertVideoUploaded } from "../../helpers/videoAccess";
import { schema, type OutputType } from "./create_POST.schema";

// Approved tutors and admins publish courses straight away. The admin team is told about every new course and can
// still edit, archive or remove one that breaks the rules.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const isAdmin = actor.role === "admin";
    if (!isAdmin && !(await isApprovedTutor(actor.id))) {
      throw new HttpError(403, "Only fully onboarded tutors can create courses. Finish your onboarding under Classes → Teach (training exam and platform fee).");
    }
    if (!isAdmin) {
      // abuse protection: no more than 10 new courses a day
      const today = await db
        .selectFrom("courses")
        .select(sql<number>`count(*)::int`.as("n"))
        .where("creatorId", "=", actor.id)
        .where("createdAt", ">", new Date(Date.now() - 24 * 3600 * 1000))
        .executeTakeFirstOrThrow();
      if (today.n >= 10) throw new HttpError(429, "You've created 10 courses today. Please try again tomorrow.");
    }

    // Uploaded lesson videos must be the creator's own files and must really be videos
    for (const l of input.lessons) {
      if (l.videoKey) {
        if (!l.videoKey.startsWith(`course-video/${actor.id}/`)) throw new HttpError(403, "Invalid video file");
        await assertVideoUploaded(l.videoKey);
      }
    }

    const courseId = await db.transaction().execute(async (trx) => {
      const c = await trx
        .insertInto("courses")
        .values({
          creatorId: actor.id,
          title: input.title,
          description: input.description,
          category: input.category,
          priceKobo: input.priceKobo,
          examFeeKobo: input.examFeeKobo,
          certificateFeeKobo: input.certificateFeeKobo,
          passMarkPercent: input.passMarkPercent,
          maxAttempts: input.maxAttempts,
          examMinutes: input.examMinutes,
          status: "published",
          publishedAt: new Date(),
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      await trx
        .insertInto("courseLessons")
        .values(
          input.lessons.map((l, i) => ({
            courseId: c.id,
            position: i + 1,
            title: l.title,
            content: l.content,
            videoUrl: l.videoUrl || null,
            videoKey: l.videoKey ?? null,
          }))
        )
        .execute();
      await trx
        .insertInto("courseQuestions")
        .values(
          input.questions.map((q, i) => ({
            courseId: c.id,
            position: i + 1,
            question: q.question,
            options: jsonValue(q.options),
            correctIndex: q.correctIndex,
          }))
        )
        .execute();
      if (isAdmin) {
        await logAudit(trx, { actorId: actor.id, action: "course.created", targetType: "course", targetId: c.id, detail: input.title });
      }
      return c.id;
    });

    if (!isAdmin) {
      const admins = await db.selectFrom("users").select("id").where("role", "=", "admin").execute();
      for (const a of admins) {
        await notify(a.id, {
          type: "course_published",
          title: "New course published",
          body: `${actor.displayName} published "${input.title}".`,
          link: "/admin",
        });
      }
    }
    return { id: courseId, status: "published" } satisfies OutputType;
  });
}
