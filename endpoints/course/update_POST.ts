import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { jsonValue } from "../../helpers/jsonColumn";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { assertVideoUploaded } from "../../helpers/videoAccess";
import { schema, type OutputType } from "./update_POST.schema";

// Edit a course. Students who already enrolled keep their access and progress (lessons are updated in place,
// and prices they already paid never change). A tutor's edit sends the course back for admin review; an admin's
// edit takes effect immediately.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const isAdmin = actor.role === "admin";
    const existing = await db
      .selectFrom("courses")
      .select(["id", "creatorId", "status", "title"])
      .where("id", "=", input.id)
      .executeTakeFirst();
    if (!existing || (!isAdmin && existing.creatorId !== actor.id)) throw new HttpError(404, "Course not found");
    if (existing.status === "archived") throw new HttpError(400, "This course was removed and can't be edited.");

    for (const l of input.lessons) {
      if (l.videoKey) {
        const ok = l.videoKey.startsWith(`course-video/${actor.id}/`) || l.videoKey.startsWith(`course-video/${existing.creatorId}/`);
        if (!ok) throw new HttpError(403, "Invalid video file");
      }
    }
    // verify only videos that are new to this course
    const oldKeys = new Set(
      (await db.selectFrom("courseLessons").select("videoKey").where("courseId", "=", existing.id).execute())
        .map((r) => r.videoKey)
        .filter((k): k is string => !!k)
    );
    for (const l of input.lessons) {
      if (l.videoKey && !oldKeys.has(l.videoKey)) await assertVideoUploaded(l.videoKey);
    }

    // Tutors' edits go live straight away. The one exception: a course an admin REJECTED must be re-approved by an admin.
    const newStatus = isAdmin
      ? existing.status === "pending" || existing.status === "rejected"
        ? existing.status
        : "published"
      : existing.status === "rejected"
        ? "pending"
        : "published";

    await db.transaction().execute(async (trx) => {
      await trx.selectFrom("courses").select("id").where("id", "=", existing.id).forUpdate().execute();
      await trx
        .updateTable("courses")
        .set({
          title: input.title,
          description: input.description,
          category: input.category,
          priceKobo: input.priceKobo,
          examFeeKobo: input.examFeeKobo,
          certificateFeeKobo: input.certificateFeeKobo,
          passMarkPercent: input.passMarkPercent,
          maxAttempts: input.maxAttempts,
          examMinutes: input.examMinutes,
          status: newStatus,
          adminNote: isAdmin ? undefined : null,
          publishedAt: newStatus === "published" ? undefined : null,
        })
        .where("id", "=", existing.id)
        .execute();

      // ---- lessons: update in place, add new, delete removed
      const currentLessons = await trx.selectFrom("courseLessons").select("id").where("courseId", "=", existing.id).execute();
      const currentLessonIds = new Set(currentLessons.map((l) => l.id));
      const keepLessonIds = new Set<number>();
      for (const l of input.lessons) {
        if (l.id) {
          if (!currentLessonIds.has(l.id)) throw new HttpError(400, "A lesson doesn't belong to this course.");
          keepLessonIds.add(l.id);
        }
      }
      const removed = currentLessons.map((l) => l.id).filter((id) => !keepLessonIds.has(id));
      if (removed.length) await trx.deleteFrom("courseLessons").where("id", "in", removed).execute();
      let pos = 1;
      for (const l of input.lessons) {
        if (l.id) {
          await trx
            .updateTable("courseLessons")
            .set({ position: pos, title: l.title, content: l.content, videoUrl: l.videoUrl || null, videoKey: l.videoKey ?? null })
            .where("id", "=", l.id)
            .execute();
        } else {
          await trx
            .insertInto("courseLessons")
            .values({ courseId: existing.id, position: pos, title: l.title, content: l.content, videoUrl: l.videoUrl || null, videoKey: l.videoKey ?? null })
            .execute();
        }
        pos += 1;
      }

      // ---- questions: same idea (open exam attempts simply grade the questions that still exist)
      const currentQs = await trx.selectFrom("courseQuestions").select("id").where("courseId", "=", existing.id).execute();
      const currentQIds = new Set(currentQs.map((q) => q.id));
      const keepQIds = new Set<number>();
      for (const q of input.questions) {
        if (q.id) {
          if (!currentQIds.has(q.id)) throw new HttpError(400, "A question doesn't belong to this course.");
          keepQIds.add(q.id);
        }
      }
      const removedQ = currentQs.map((q) => q.id).filter((id) => !keepQIds.has(id));
      if (removedQ.length) await trx.deleteFrom("courseQuestions").where("id", "in", removedQ).execute();
      pos = 1;
      for (const q of input.questions) {
        if (q.id) {
          await trx
            .updateTable("courseQuestions")
            .set({ position: pos, question: q.question, options: jsonValue(q.options), correctIndex: q.correctIndex })
            .where("id", "=", q.id)
            .execute();
        } else {
          await trx
            .insertInto("courseQuestions")
            .values({ courseId: existing.id, position: pos, question: q.question, options: jsonValue(q.options), correctIndex: q.correctIndex })
            .execute();
        }
        pos += 1;
      }
      if (isAdmin) {
        await logAudit(trx, { actorId: actor.id, action: "course.edited", targetType: "course", targetId: existing.id, detail: input.title });
      }
    });

    if (!isAdmin) {
      const admins = await db.selectFrom("users").select("id").where("role", "=", "admin").execute();
      for (const a of admins) {
        await notify(a.id, {
          type: "course_review",
          title: newStatus === "pending" ? "Course resubmitted: review needed" : "Course updated",
          body: `${actor.displayName} updated "${input.title}".`,
          link: "/admin",
        });
      }
    }
    return { status: newStatus } satisfies OutputType;
  });
}