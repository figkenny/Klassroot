import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getClassAccess } from "../../helpers/classroomAccess";
import { loadLockReasons } from "../../helpers/classProgress";
import { GENERAL_TOPIC, asLessonKind, lessonTitle } from "../../helpers/classroomLessons";
import { HttpError } from "../../helpers/HttpError";
import { publicName } from "../../helpers/publicName";
import { stripLessonMarkup } from "../../helpers/lessonFormat";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type AssessmentSummary, type OutputType } from "./lessons_GET.schema";

// The classroom as a navigable index: every post with its kind, subject, topic and date, but no comments and no
// exam questions. The page groups and filters this list by subject, topic or date.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const a = await getClassAccess(input.classId, actor.id, actor.role);
    if (!a.canView) throw new HttpError(403, "Join this class to see its lessons.");

    const cls = await db
      .selectFrom("classrooms")
      .select(["startsAt", "durationMinutes", "joinLink", "subject"])
      .where("id", "=", a.cls.id)
      .executeTakeFirstOrThrow();
    const tutor = await db.selectFrom("users").select(["displayName", "role"]).where("id", "=", a.cls.tutorId).executeTakeFirst();
    const tutorIsKlassroot = tutor?.role === "admin";

    const posts = await db
      .selectFrom("classroomPosts")
      .select(["id", "authorId", "body", "createdAt", "kind", "title", "subject", "topic"])
      .where("classroomId", "=", a.cls.id)
      .orderBy("id", "desc")
      .limit(500)
      .execute();
    const ids = posts.map((p) => p.id);

    // who posted and who commented (newest commenters first), shown on each row of the list
    const commentRows = ids.length
      ? await db.selectFrom("classroomComments").select(["postId", "authorId"]).where("postId", "in", ids).orderBy("id", "desc").limit(3000).execute()
      : [];
    const nameIds = Array.from(new Set([...posts.map((p) => p.authorId), ...commentRows.map((c) => c.authorId)]));
    const nameRows = nameIds.length ? await db.selectFrom("users").select(["id", "displayName", "role"]).where("id", "in", nameIds).execute() : [];
    const nameOf = (id: number) => {
      const u = nameRows.find((x) => x.id === id);
      return u ? publicName(u, actor.role) : "Member";
    };
    const commentersOf = (postId: number): string[] => {
      const seen: number[] = [];
      for (const c of commentRows) if (c.postId === postId && !seen.includes(c.authorId)) seen.push(c.authorId);
      return seen.slice(0, 3).map(nameOf);
    };

    const counts = ids.length
      ? await db
          .selectFrom("classroomComments")
          .select(["postId", sql<number>`count(*)::int`.as("n")])
          .where("postId", "in", ids)
          .groupBy("postId")
          .execute()
      : [];
    const assessments = ids.length
      ? await db
          .selectFrom("classroomAssessments")
          .select([
            "id",
            "postId",
            "timeLimitMinutes",
            sql<number>`(select count(*)::int from classroom_questions q where q.assessment_id = classroom_assessments.id)`.as("questionCount"),
            sql<number>`(select coalesce(sum(q.marks), 0)::int from classroom_questions q where q.assessment_id = classroom_assessments.id)`.as("totalMarks"),
          ])
          .where("postId", "in", ids)
          .execute()
      : [];
    const aIds = assessments.map((x) => x.id);
    const mod = a.isTutor || a.isAdmin;
    const mine =
      !mod && aIds.length
        ? await db
            .selectFrom("classroomAttempts")
            .select(["assessmentId", "submittedAt", "score", "total"])
            .where("studentId", "=", actor.id)
            .where("assessmentId", "in", aIds)
            .execute()
        : [];
    const submitted =
      mod && aIds.length
        ? await db
            .selectFrom("classroomAttempts")
            .select(["assessmentId", sql<number>`count(*)::int`.as("n")])
            .where("assessmentId", "in", aIds)
            .where("submittedAt", "is not", null)
            .groupBy("assessmentId")
            .execute()
        : [];
    const enrolled = await db
      .selectFrom("classroomEnrollments")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("classroomId", "=", a.cls.id)
      .executeTakeFirst();

    const locks = !mod && a.isEnrolled ? await loadLockReasons(a.cls.id, actor.id, cls.subject) : new Map<number, string>();

    const summary = (postId: number): AssessmentSummary | null => {
      const x = assessments.find((s) => s.postId === postId);
      if (!x || x.questionCount === 0) return null;
      const base: AssessmentSummary = { questionCount: x.questionCount, totalMarks: x.totalMarks, timeLimitMinutes: x.timeLimitMinutes };
      if (mod) return { ...base, submissions: submitted.find((s) => s.assessmentId === x.id)?.n ?? 0 };
      const m = mine.find((r) => r.assessmentId === x.id);
      if (!m) return { ...base, myStatus: "not_started", lockedReason: locks.get(postId) };
      if (!m.submittedAt) return { ...base, myStatus: "in_progress" };
      return { ...base, myStatus: "submitted", myScore: m.score ?? 0, myTotal: m.total ?? x.totalMarks };
    };

    return {
      classTitle: a.cls.title,
      classSubject: cls.subject,
      tutorName: tutor ? publicName(tutor, actor.role) : "Tutor",
      byKlassroot: tutorIsKlassroot,
      startsAt: new Date(cls.startsAt).toISOString(),
      durationMinutes: cls.durationMinutes,
      joinLink: cls.joinLink,
      canPost: a.isTutor,
      canComment: a.canComment,
      isTutor: a.isTutor,
      enrolledCount: Number(enrolled?.n ?? 0),
      items: posts.map((p) => ({
        id: p.id,
        kind: asLessonKind(p.kind),
        title: lessonTitle(p.title, p.body),
        subject: p.subject?.trim() || cls.subject,
        topic: p.topic?.trim() || GENERAL_TOPIC,
        createdAt: new Date(p.createdAt).toISOString(),
        snippet: stripLessonMarkup(p.body).replace(/\s+/g, " ").trim().slice(0, 140),
        commentCount: counts.find((c) => c.postId === p.id)?.n ?? 0,
        authorName: nameOf(p.authorId),
        commenters: commentersOf(p.id),
        assessment: summary(p.id),
      })),
    } satisfies OutputType;
  });
}
