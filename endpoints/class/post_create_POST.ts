import { publish } from "@floot/realtime";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getClassAccess } from "../../helpers/classroomAccess";
import { LESSON_LABEL, canHaveAssessment } from "../../helpers/classroomLessons";
import { HttpError } from "../../helpers/HttpError";
import { assertClassFileUploaded } from "../../helpers/classFiles";
import { CLASS_FILE_TYPES, type ClassFileType } from "../../helpers/classroomRules";
import { stripLessonMarkup } from "../../helpers/lessonFormat";
import { jsonValue } from "../../helpers/jsonColumn";
import { cleanDiagram } from "../../helpers/aiParse";
import { channels } from "../../helpers/realtimeChannels";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./post_create_POST.schema";

// Only the classroom's tutor can start a post. A classwork, test or homework can carry auto-marked questions.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const a = await getClassAccess(input.classId, actor.id, actor.role);
    if (!a.isTutor) throw new HttpError(403, "Only the tutor can post in this classroom.");
    const kind = input.kind ?? "other";
    if (input.assessment && !canHaveAssessment(kind)) {
      throw new HttpError(400, "Only classwork, tests and homework can have questions.");
    }
    // only a diagram made of known shapes is kept (cleanDiagram drops anything else)
    const diagram = input.diagram ? cleanDiagram(input.diagram) : null;
    // every attached file must be one this tutor uploaded for this class, and must really be a video / PDF
    const files: { key: string; kind: string; name: string; size: number }[] = [];
    for (const f of input.attachments ?? []) {
      const type = f.fileKey.split(".").pop() as ClassFileType;
      if (!CLASS_FILE_TYPES.includes(type) || !f.fileKey.startsWith(`class-file/${a.cls.id}/${actor.id}/`)) {
        throw new HttpError(400, "One of the attached files isn't valid. Please upload it again.");
      }
      await assertClassFileUploaded(f.fileKey, type);
      files.push({ key: f.fileKey, kind: type === "pdf" ? "pdf" : "video", name: f.fileName, size: f.sizeBytes });
    }
    const recent = await db
      .selectFrom("classroomPosts")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("authorId", "=", actor.id)
      .where("createdAt", ">", new Date(Date.now() - 60_000))
      .executeTakeFirstOrThrow();
    if (recent.n >= 5) throw new HttpError(429, "You're posting too quickly. Please wait a minute.");

    const postId = await db.transaction().execute(async (trx) => {
      const row = await trx
        .insertInto("classroomPosts")
        .values({
          classroomId: a.cls.id,
          authorId: actor.id,
          body: input.body,
          kind,
          title: input.title || null,
          // a class teaches one subject only: whatever the app sends, posts are filed under the class's own subject
          subject: a.cls.subject || input.subject || null,
          topic: input.topic || null,
          diagram: diagram ? jsonValue(diagram) : null,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (files.length > 0) {
        await trx
          .insertInto("classroomAttachments")
          .values(files.map((f) => ({ postId: row.id, kind: f.kind, storageKey: f.key, fileName: f.name, sizeBytes: f.size })))
          .execute();
      }
      if (input.assessment) {
        const as = await trx
          .insertInto("classroomAssessments")
          .values({ postId: row.id, timeLimitMinutes: input.assessment.timeLimitMinutes ?? null })
          .returning("id")
          .executeTakeFirstOrThrow();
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
      return row.id;
    });

    // tell every student who joined (saved to their notifications in one go)
    const label = input.assessment ? `${LESSON_LABEL[kind as keyof typeof LESSON_LABEL] ?? "Post"} (computer-based)` : LESSON_LABEL[kind as keyof typeof LESSON_LABEL] ?? "post";
    const students = await db.selectFrom("classroomEnrollments").select("studentId").where("classroomId", "=", a.cls.id).execute();
    if (students.length > 0) {
      const preview = input.title || stripLessonMarkup(input.body).replace(/\s+/g, " ").trim();
      await db
        .insertInto("notifications")
        .values(
          students.map((s) => ({
            userId: s.studentId,
            type: "class_post",
            title: `New ${label.toLowerCase()} in ${a.cls.title}`.slice(0, 100),
            body: preview.length > 100 ? preview.slice(0, 100) + "…" : preview,
            link: "/dashboard",
          }))
        )
        .execute();
    }

    // instant update for everyone who has the board open
    const pushed = await publish(channels.classroom(a.cls.id), { kind: "board" });
    if (!pushed.ok) console.error("board publish failed", pushed.error);
    return { id: postId } satisfies OutputType;
  });
}
