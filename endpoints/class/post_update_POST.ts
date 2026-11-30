import { publish } from "@floot/realtime";
import { db } from "../../helpers/db";
import { getClassAccess } from "../../helpers/classroomAccess";
import { canHaveAssessment } from "../../helpers/classroomLessons";
import { HttpError } from "../../helpers/HttpError";
import { assertClassFileUploaded } from "../../helpers/classFiles";
import { CLASS_FILE_TYPES, MAX_POST_ATTACHMENTS, type ClassFileType } from "../../helpers/classroomRules";
import { jsonValue } from "../../helpers/jsonColumn";
import { channels } from "../../helpers/realtimeChannels";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./post_update_POST.schema";

// The classroom's tutor can change their own lessons, classwork, tests and homework. The wording, topic, files and
// questions can all be edited. Once a student has started an exam its questions are locked, because their answers
// and marks were recorded against those questions.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const post = await db
      .selectFrom("classroomPosts")
      .select(["id", "classroomId", "kind"])
      .where("id", "=", input.postId)
      .executeTakeFirst();
    if (!post) throw new HttpError(404, "Post not found");
    const a = await getClassAccess(post.classroomId, actor.id, actor.role);
    if (!a.isTutor) throw new HttpError(403, "Only the tutor can edit posts in this classroom.");

    const existing = await db.selectFrom("classroomAssessments").select(["id", "timeLimitMinutes"]).where("postId", "=", post.id).executeTakeFirst();
    const wantsExamChange = !!input.assessment || !!input.removeAssessment;
    if (input.assessment && !canHaveAssessment(post.kind)) throw new HttpError(400, "Only classwork, tests and homework can have questions.");

    // new files must be ones this tutor uploaded for this class
    const added: { key: string; kind: string; name: string; size: number }[] = [];
    for (const f of input.newAttachments ?? []) {
      const type = f.fileKey.split(".").pop() as ClassFileType;
      if (!CLASS_FILE_TYPES.includes(type) || !f.fileKey.startsWith(`class-file/${a.cls.id}/${actor.id}/`)) {
        throw new HttpError(400, "One of the attached files isn't valid. Please upload it again.");
      }
      await assertClassFileUploaded(f.fileKey, type);
      added.push({ key: f.fileKey, kind: type === "pdf" ? "pdf" : "video", name: f.fileName, size: f.sizeBytes });
    }

    await db.transaction().execute(async (trx) => {
      // a student who has started the exam locks its questions
      if (existing && wantsExamChange) {
        const started = await trx.selectFrom("classroomAttempts").select("id").where("assessmentId", "=", existing.id).limit(1).executeTakeFirst();
        if (started) {
          throw new HttpError(409, "A student has already started this exam, so its questions can't be changed. You can still edit the instructions, topic and files, or let a student retake it from the results list.");
        }
      }

      const patch: { title?: string; topic?: string | null; body?: string } = {};
      if (input.title !== undefined) patch.title = input.title;
      if (input.topic !== undefined) patch.topic = input.topic || null;
      if (input.body !== undefined) patch.body = input.body;
      if (Object.keys(patch).length > 0) await trx.updateTable("classroomPosts").set(patch).where("id", "=", post.id).execute();

      // files: drop the ones not kept, then add the new ones (never more than the limit)
      if (input.keepAttachmentIds !== undefined) {
        const keep = input.keepAttachmentIds;
        let del = trx.deleteFrom("classroomAttachments").where("postId", "=", post.id);
        if (keep.length > 0) del = del.where("id", "not in", keep);
        await del.execute();
      }
      if (added.length > 0) {
        const have = await trx.selectFrom("classroomAttachments").select("id").where("postId", "=", post.id).execute();
        if (have.length + added.length > MAX_POST_ATTACHMENTS) throw new HttpError(400, "You can attach up to 4 files to one post");
        await trx
          .insertInto("classroomAttachments")
          .values(added.map((f) => ({ postId: post.id, kind: f.kind, storageKey: f.key, fileName: f.name, sizeBytes: f.size })))
          .execute();
      }

      if (input.removeAssessment && existing) {
        await trx.deleteFrom("classroomAssessments").where("id", "=", existing.id).execute();
      } else if (input.assessment) {
        const as =
          existing ??
          (await trx
            .insertInto("classroomAssessments")
            .values({ postId: post.id, timeLimitMinutes: input.assessment.timeLimitMinutes ?? null })
            .returning(["id", "timeLimitMinutes"])
            .executeTakeFirstOrThrow());
        if (existing) {
          await trx.updateTable("classroomAssessments").set({ timeLimitMinutes: input.assessment.timeLimitMinutes ?? null }).where("id", "=", existing.id).execute();
          await trx.deleteFrom("classroomQuestions").where("assessmentId", "=", existing.id).execute();
        }
        await trx
          .insertInto("classroomQuestions")
          .values(
            input.assessment.questions.map((q, i) => ({
              assessmentId: as.id,
              position: i + 1,
              question: q.question,
              options: jsonValue(q.options),
              correctIndex: q.correctIndex,
              marks: q.marks ?? 1,
              note: q.note ?? "",
              explanation: q.explanation ?? "",
            }))
          )
          .execute();
      }
    });

    const pushed = await publish(channels.classroom(a.cls.id), { kind: "board" });
    if (!pushed.ok) console.error("board publish failed", pushed.error);
    return { ok: true } satisfies OutputType;
  });
}
