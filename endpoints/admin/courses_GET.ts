import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { jsonArray } from "../../helpers/jsonColumn";
import { signedPrivateUrl } from "../../helpers/tutorAccess";
import type { OutputType } from "./courses_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const courses = await db
      .selectFrom("courses")
      .innerJoin("users", "users.id", "courses.creatorId")
      .select([
        "courses.id",
        "courses.title",
        "courses.description",
        "courses.category",
        "courses.status",
        "courses.adminNote",
        "courses.priceKobo",
        "courses.examFeeKobo",
        "courses.certificateFeeKobo",
        "courses.passMarkPercent",
        "courses.createdAt",
        "users.displayName as creatorName",
      ])
      .orderBy("courses.status", "desc") // pending first
      .orderBy("courses.id", "desc")
      .limit(50)
      .execute();
    const ids = courses.map((c) => c.id);
    const lessons = ids.length
      ? await db.selectFrom("courseLessons").select(["courseId", "title", "content", "videoUrl", "videoKey"]).where("courseId", "in", ids).orderBy("position").execute()
      : [];
    const playUrls = await Promise.all(lessons.map((l) => (l.videoKey ? signedPrivateUrl(l.videoKey) : Promise.resolve(null))));
    const questions = ids.length
      ? await db.selectFrom("courseQuestions").select(["courseId", "question", "options", "correctIndex"]).where("courseId", "in", ids).orderBy("position").execute()
      : [];
    return {
      items: courses.map((c) => ({
        ...c,
        createdAt: new Date(c.createdAt).toISOString(),
        lessons: lessons
          .map((l, i) => ({ l, url: playUrls[i] }))
          .filter((x) => x.l.courseId === c.id)
          .map((x) => ({ title: x.l.title, content: x.l.content, videoUrl: x.l.videoUrl, videoPlayUrl: x.url })),
        questions: questions
          .filter((q) => q.courseId === c.id)
          .map((q) => ({ question: q.question, options: jsonArray<string>(q.options), correctIndex: q.correctIndex })),
      })),
    } satisfies OutputType;
  });
}