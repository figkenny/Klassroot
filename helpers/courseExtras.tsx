import { sql, type Kysely } from "kysely";
import type { DB } from "./schema";
import { HttpError } from "./HttpError";
import { jsonArray, jsonValue } from "./jsonColumn";

// Backend only. The details a tutor adds to a course: estimated time, requirements, learning outcomes (linked to the
// lessons that teach them) and short quizzes on each lesson. Only the course's creator (or an admin) can read or change
// them, and nothing is generated for them.
type Db = Kysely<DB>;
type Actor = { id: number; role: string };

export type ExtrasInput = {
  courseId: number;
  estimatedMinutes: number | null;
  requirements: string;
  outcomes: { id?: number; text: string; lessonIds: number[] }[];
  quizzes: { lessonId: number; questions: { id?: number; question: string; options: string[]; correctIndex: number; explanation: string }[] }[];
};

async function ownCourse(db: Db, actor: Actor, courseId: number) {
  const c = await db.selectFrom("courses").select(["id", "creatorId", "estimatedMinutes", "requirements"]).where("id", "=", courseId).executeTakeFirst();
  if (!c || (actor.role !== "admin" && c.creatorId !== actor.id)) throw new HttpError(404, "Course not found");
  return c;
}

export async function getCourseExtras(db: Db, actor: Actor, courseId: number) {
  const c = await ownCourse(db, actor, courseId);
  const [lessons, outcomes, links, questions] = await Promise.all([
    db.selectFrom("courseLessons").select(["id", "title", "position"]).where("courseId", "=", courseId).orderBy("position").execute(),
    db.selectFrom("courseOutcomes").select(["id", "text", "position"]).where("courseId", "=", courseId).orderBy("position").execute(),
    db.selectFrom("lessonOutcomes as lo").innerJoin("courseOutcomes as o", "o.id", "lo.outcomeId").select(["lo.lessonId", "lo.outcomeId"]).where("o.courseId", "=", courseId).execute(),
    db.selectFrom("lessonQuizQuestions").selectAll().where("courseId", "=", courseId).where("active", "=", true).orderBy("position").execute(),
  ]);
  return {
    estimatedMinutes: c.estimatedMinutes,
    requirements: c.requirements ?? "",
    outcomes: outcomes.map((o) => ({ id: o.id, text: o.text, lessonIds: links.filter((l) => l.outcomeId === o.id).map((l) => l.lessonId) })),
    lessons: lessons.map((l) => ({
      id: l.id,
      title: l.title,
      questions: questions
        .filter((q) => q.lessonId === l.id)
        .map((q) => ({ id: q.id, question: q.question, options: jsonArray<string>(q.options), correctIndex: q.correctIndex, explanation: q.explanation })),
    })),
  };
}

// Run inside one transaction. Existing outcomes and questions are updated in place so learners' results and review
// schedules are kept; a question that learners have already answered is switched off instead of deleted, so their
// past results stay readable.
export async function saveCourseExtras(db: Db, actor: Actor, input: ExtrasInput): Promise<void> {
  await ownCourse(db, actor, input.courseId);
  const lessons = await db.selectFrom("courseLessons").select("id").where("courseId", "=", input.courseId).execute();
  const lessonIds = new Set(lessons.map((l) => l.id));

  await db
    .updateTable("courses")
    .set({ estimatedMinutes: input.estimatedMinutes, requirements: input.requirements.trim() ? input.requirements.trim() : null })
    .where("id", "=", input.courseId)
    .execute();

  // ----- outcomes
  const current = await db.selectFrom("courseOutcomes").select("id").where("courseId", "=", input.courseId).execute();
  const currentIds = new Set(current.map((o) => o.id));
  const keep = new Set<number>();
  for (const o of input.outcomes) {
    if (o.id !== undefined) {
      if (!currentIds.has(o.id)) throw new HttpError(400, "An outcome doesn't belong to this course.");
      keep.add(o.id);
    }
  }
  const drop = current.map((o) => o.id).filter((id) => !keep.has(id));
  if (drop.length) await db.deleteFrom("courseOutcomes").where("id", "in", drop).execute();
  const finalIds: number[] = [];
  let pos = 1;
  for (const o of input.outcomes) {
    let id = o.id;
    if (id !== undefined) {
      await db.updateTable("courseOutcomes").set({ text: o.text, position: pos }).where("id", "=", id).execute();
    } else {
      const row = await db.insertInto("courseOutcomes").values({ courseId: input.courseId, position: pos, text: o.text }).returning("id").executeTakeFirstOrThrow();
      id = row.id;
    }
    finalIds.push(id);
    pos += 1;
  }
  if (finalIds.length) {
    await db.deleteFrom("lessonOutcomes").where("outcomeId", "in", finalIds).execute();
    const rows = input.outcomes.flatMap((o, i) =>
      Array.from(new Set(o.lessonIds))
        .filter((l) => lessonIds.has(l))
        .map((l) => ({ lessonId: l, outcomeId: finalIds[i] }))
    );
    if (rows.length) await db.insertInto("lessonOutcomes").values(rows).execute();
  }

  // ----- lesson quizzes
  for (const quiz of input.quizzes) {
    if (!lessonIds.has(quiz.lessonId)) throw new HttpError(400, "A quiz was attached to a lesson that isn't in this course.");
    const existing = await db.selectFrom("lessonQuizQuestions").select("id").where("lessonId", "=", quiz.lessonId).execute();
    const existingIds = new Set(existing.map((q) => q.id));
    const kept = new Set<number>();
    for (const q of quiz.questions) {
      if (q.id !== undefined) {
        if (!existingIds.has(q.id)) throw new HttpError(400, "A quiz question doesn't belong to this lesson.");
        kept.add(q.id);
      }
    }
    for (const id of existing.map((q) => q.id).filter((i) => !kept.has(i))) {
      const answered = await db.selectFrom("lessonQuizAnswers").select("id").where("questionId", "=", id).limit(1).execute();
      if (answered.length > 0) await db.updateTable("lessonQuizQuestions").set({ active: false }).where("id", "=", id).execute();
      else await db.deleteFrom("lessonQuizQuestions").where("id", "=", id).execute();
    }
    let p = 1;
    for (const q of quiz.questions) {
      const vals = { position: p, question: q.question, options: jsonValue(q.options), correctIndex: q.correctIndex, explanation: q.explanation, active: true };
      if (q.id !== undefined) await db.updateTable("lessonQuizQuestions").set(vals).where("id", "=", q.id).execute();
      else await db.insertInto("lessonQuizQuestions").values({ lessonId: quiz.lessonId, courseId: input.courseId, ...vals }).execute();
      p += 1;
    }
  }
  void sql;
}
