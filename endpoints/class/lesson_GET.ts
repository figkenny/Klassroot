import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getClassAccess } from "../../helpers/classroomAccess";
import { loadLockReasons, markPostRead } from "../../helpers/classProgress";
import { GENERAL_TOPIC, asLessonKind, lessonTitle } from "../../helpers/classroomLessons";
import { HttpError } from "../../helpers/HttpError";
import { cleanDiagram } from "../../helpers/aiParse";
import { publicName } from "../../helpers/publicName";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { BoardAuthor } from "./posts_GET.schema";
import { schema, type OutputType } from "./lesson_GET.schema";
import type { AssessmentSummary } from "./lessons_GET.schema";

const safeParse = (s: string): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

// One post in full: its text, its comments and a summary of its exam (never the questions or the answers).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const p = await db
      .selectFrom("classroomPosts")
      .select(["id", "classroomId", "authorId", "body", "createdAt", "kind", "title", "subject", "topic", "diagram"])
      .where("id", "=", input.postId)
      .executeTakeFirst();
    if (!p) throw new HttpError(404, "Post not found");
    const a = await getClassAccess(p.classroomId, actor.id, actor.role);
    if (!a.canView) throw new HttpError(403, "Join this class to see its lessons.");
    const cls = await db.selectFrom("classrooms").select("subject").where("id", "=", a.cls.id).executeTakeFirstOrThrow();

    const comments = await db
      .selectFrom("classroomComments")
      .select(["id", "authorId", "body", "createdAt"])
      .where("postId", "=", p.id)
      .orderBy("id")
      .limit(500)
      .execute();
    const userIds = Array.from(new Set([a.cls.tutorId, p.authorId, ...comments.map((c) => c.authorId)]));
    const users = await db.selectFrom("users").select(["id", "displayName", "avatarUrl", "role"]).where("id", "in", userIds).execute();
    // the admin is only ever "Klassroot" to members: no real name, no photo
    const author = (id: number): BoardAuthor => {
      const u = users.find((x) => x.id === id);
      const hide = !!u && u.role === "admin" && actor.role !== "admin";
      return {
        id,
        name: u ? publicName(u, actor.role) : "Member",
        avatarUrl: hide ? null : u?.avatarUrl ?? null,
        isTutor: id === a.cls.tutorId,
        isKlassroot: !!u && u.role === "admin",
      };
    };
    const mod = a.isTutor || a.isAdmin;
    // opening a post counts as reading it; that is what unlocks the classwork, test and homework after a lesson
    if (!mod && a.isEnrolled) await markPostRead(p.id, actor.id);
    const lockedReason = !mod && a.isEnrolled ? (await loadLockReasons(a.cls.id, actor.id, cls.subject)).get(p.id) : undefined;

    let assessment: AssessmentSummary | null = null;
    const x = await db
      .selectFrom("classroomAssessments")
      .select([
        "id",
        "timeLimitMinutes",
        sql<number>`(select count(*)::int from classroom_questions q where q.assessment_id = classroom_assessments.id)`.as("questionCount"),
        sql<number>`(select coalesce(sum(q.marks), 0)::int from classroom_questions q where q.assessment_id = classroom_assessments.id)`.as("totalMarks"),
      ])
      .where("postId", "=", p.id)
      .executeTakeFirst();
    if (x && x.questionCount > 0) {
      const base: AssessmentSummary = { questionCount: x.questionCount, totalMarks: x.totalMarks, timeLimitMinutes: x.timeLimitMinutes };
      if (mod) {
        const n = await db
          .selectFrom("classroomAttempts")
          .select(sql<number>`count(*)::int`.as("n"))
          .where("assessmentId", "=", x.id)
          .where("submittedAt", "is not", null)
          .executeTakeFirstOrThrow();
        assessment = { ...base, submissions: n.n };
      } else {
        const m = await db
          .selectFrom("classroomAttempts")
          .select(["submittedAt", "score", "total"])
          .where("assessmentId", "=", x.id)
          .where("studentId", "=", actor.id)
          .executeTakeFirst();
        assessment = !m
          ? { ...base, myStatus: "not_started", lockedReason }
          : !m.submittedAt
            ? { ...base, myStatus: "in_progress" }
            : { ...base, myStatus: "submitted", myScore: m.score ?? 0, myTotal: m.total ?? x.totalMarks };
      }
    }

    const files = await db
      .selectFrom("classroomAttachments")
      .select(["id", "kind", "fileName", "sizeBytes"])
      .where("postId", "=", p.id)
      .orderBy("id")
      .execute();

    return {
      attachments: files.map((f) => ({ id: f.id, kind: f.kind === "pdf" ? ("pdf" as const) : ("video" as const), fileName: f.fileName, sizeBytes: f.sizeBytes })),
      diagram: cleanDiagram(typeof p.diagram === "string" ? safeParse(p.diagram) : p.diagram),
      id: p.id,
      classId: p.classroomId,
      kind: asLessonKind(p.kind),
      title: lessonTitle(p.title, p.body),
      subject: p.subject?.trim() || cls.subject,
      topic: p.topic?.trim() || GENERAL_TOPIC,
      body: p.body,
      createdAt: new Date(p.createdAt).toISOString(),
      author: author(p.authorId),
      canDelete: mod,
      canComment: a.canComment,
      isTutor: a.isTutor,
      assessment,
      comments: comments.map((c) => ({
        id: c.id,
        body: c.body,
        createdAt: new Date(c.createdAt).toISOString(),
        author: author(c.authorId),
        canDelete: mod || c.authorId === actor.id,
      })),
    } satisfies OutputType;
  });
}
