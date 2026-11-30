import { db } from "./db";
import { GENERAL_TOPIC, lessonTitle, lockReasonFor, type OrderPost } from "./classroomLessons";

// Backend only. Works out which classroom posts are still locked for one student (lesson, then classwork, then
// test, then homework, inside each topic). Only computer-based exams are ever locked.
export async function loadLockReasons(classroomId: number, studentId: number, classSubject: string): Promise<Map<number, string>> {
  const posts = await db
    .selectFrom("classroomPosts")
    .select(["id", "kind", "title", "body", "subject", "topic"])
    .where("classroomId", "=", classroomId)
    .limit(1000)
    .execute();
  const ids = posts.map((p) => p.id);
  const out = new Map<number, string>();
  if (ids.length === 0) return out;

  const [assessments, reads] = await Promise.all([
    db
      .selectFrom("classroomAssessments")
      .select(["id", "postId"])
      .where("postId", "in", ids)
      .where((eb) => eb.exists(eb.selectFrom("classroomQuestions").select("id").whereRef("classroomQuestions.assessmentId", "=", "classroomAssessments.id")))
      .execute(),
    db.selectFrom("classroomPostReads").select("postId").where("studentId", "=", studentId).where("postId", "in", ids).execute(),
  ]);
  const attempts = assessments.length
    ? await db
        .selectFrom("classroomAttempts")
        .select("assessmentId")
        .where("studentId", "=", studentId)
        .where("submittedAt", "is not", null)
        .where("assessmentId", "in", assessments.map((a) => a.id))
        .execute()
    : [];

  const examPostByAssessment = new Map(assessments.map((a) => [a.id, a.postId]));
  const hasExam = new Set(assessments.map((a) => a.postId));
  const submittedPosts = new Set(attempts.map((a) => examPostByAssessment.get(a.assessmentId)).filter((x): x is number => x !== undefined));
  const readPosts = new Set(reads.map((r) => r.postId));
  const done = new Set<number>();
  for (const p of posts) if (hasExam.has(p.id) ? submittedPosts.has(p.id) : readPosts.has(p.id)) done.add(p.id);

  const order: OrderPost[] = posts.map((p) => ({
    id: p.id,
    kind: p.kind,
    subject: p.subject?.trim() || classSubject,
    topic: p.topic?.trim() || GENERAL_TOPIC,
    title: lessonTitle(p.title, p.body),
  }));
  for (const p of order) {
    if (!hasExam.has(p.id)) continue;
    const why = lockReasonFor(p, order, done);
    if (why) out.set(p.id, why);
  }
  return out;
}

// A student opening a post counts as reading it.
export async function markPostRead(postId: number, studentId: number): Promise<void> {
  await db
    .insertInto("classroomPostReads")
    .values({ postId, studentId })
    .onConflict((oc) => oc.columns(["postId", "studentId"]).doNothing())
    .execute();
}
