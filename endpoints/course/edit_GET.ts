import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { jsonArray } from "../../helpers/jsonColumn";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./edit_GET.schema";

// The full course (including correct answers) for the people allowed to edit it: its creator and admins.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const c = await db.selectFrom("courses").selectAll().where("id", "=", input.id).executeTakeFirst();
    if (!c || (actor.role !== "admin" && c.creatorId !== actor.id)) throw new HttpError(404, "Course not found");
    const [lessons, questions] = await Promise.all([
      db.selectFrom("courseLessons").select(["id", "title", "content", "videoUrl", "videoKey"]).where("courseId", "=", c.id).orderBy("position").execute(),
      db.selectFrom("courseQuestions").select(["id", "question", "options", "correctIndex"]).where("courseId", "=", c.id).orderBy("position").execute(),
    ]);
    return {
      id: c.id,
      title: c.title,
      description: c.description,
      category: c.category,
      priceKobo: c.priceKobo,
      examFeeKobo: c.examFeeKobo,
      certificateFeeKobo: c.certificateFeeKobo,
      passMarkPercent: c.passMarkPercent,
      maxAttempts: c.maxAttempts,
      examMinutes: c.examMinutes,
      status: c.status,
      lessons: lessons.map((l) => ({ id: l.id, title: l.title, content: l.content, videoUrl: l.videoUrl ?? "", videoKey: l.videoKey })),
      questions: questions.map((q) => ({ id: q.id, question: q.question, options: jsonArray<string>(q.options), correctIndex: q.correctIndex })),
    } satisfies OutputType;
  });
}