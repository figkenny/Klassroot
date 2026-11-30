import { db } from "./db";
import { getClassAccess } from "./classroomAccess";
import { SUBMIT_GRACE_SECONDS } from "./classroomLessons";
import { HttpError } from "./HttpError";
import { jsonArray } from "./jsonColumn";

// Backend only. Loads one classroom exam with its questions and who is asking.
export async function loadAssessment(postId: number, actor: { id: number; role: string }) {
  const post = await db
    .selectFrom("classroomPosts")
    .select(["id", "classroomId", "kind", "title", "body"])
    .where("id", "=", postId)
    .executeTakeFirst();
  if (!post) throw new HttpError(404, "Post not found");
  const access = await getClassAccess(post.classroomId, actor.id, actor.role);
  if (!access.canView) throw new HttpError(403, "Join this class to see this.");
  const assessment = await db
    .selectFrom("classroomAssessments")
    .select(["id", "timeLimitMinutes"])
    .where("postId", "=", post.id)
    .executeTakeFirst();
  if (!assessment) throw new HttpError(404, "This post has no questions.");
  const rows = await db
    .selectFrom("classroomQuestions")
    .select(["id", "position", "question", "options", "correctIndex", "marks", "note", "explanation"])
    .where("assessmentId", "=", assessment.id)
    .orderBy("position")
    .execute();
  const questions = rows.map((q) => ({ ...q, options: jsonArray<string>(q.options) }));
  return { post, access, assessment, questions, mod: access.isTutor || access.isAdmin };
}

// When the time limit ran out (plus a short grace for slow connections).
export const deadlineOf = (startedAt: Date | string, limitMinutes: number | null, graceSeconds = 0): Date | null =>
  limitMinutes ? new Date(new Date(startedAt).getTime() + limitMinutes * 60_000 + graceSeconds * 1000) : null;

export const isPastDeadline = (startedAt: Date | string, limitMinutes: number | null, now = new Date()): boolean => {
  const d = deadlineOf(startedAt, limitMinutes, SUBMIT_GRACE_SECONDS);
  return !!d && now.getTime() > d.getTime();
};

// Reads the answers saved on an attempt (they are stored as a JSON object).
export const readAnswers = (v: unknown): Record<string, unknown> => {
  let x: unknown = v;
  for (let i = 0; i < 2 && typeof x === "string"; i++) {
    try {
      x = JSON.parse(x);
    } catch {
      return {};
    }
  }
  return x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
};
