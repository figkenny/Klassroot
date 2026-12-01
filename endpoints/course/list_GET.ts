import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { publisherAvatar, publisherName } from "../../helpers/publicName";
import type { OutputType } from "./list_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const rows = await db
      .selectFrom("courses")
      .innerJoin("users", "users.id", "courses.creatorId")
      .select([
        "courses.id",
        "courses.title",
        "courses.description",
        "courses.category",
        "courses.priceKobo",
        "courses.examFeeKobo",
        "courses.certificateFeeKobo",
        "courses.passMarkPercent",
        "courses.creatorId",
        "users.displayName as creatorName",
        "users.avatarUrl as creatorAvatarUrl",
        "users.role as creatorRole",
        sql<number>`(select count(*)::int from course_lessons l where l.course_id = courses.id)`.as("lessonCount"),
        sql<number>`(select count(*)::int from course_enrollments e where e.course_id = courses.id)`.as("enrolledCount"),
        sql<boolean>`exists (select 1 from course_enrollments e where e.course_id = courses.id and e.student_id = ${actor.id})`.as("isEnrolled"),
      ])
      .where("courses.status", "=", "published")
      // a suspended or removed creator's courses are hidden from the list
      .where(sql<boolean>`(users.removed_at is null and (users.suspended_until is null or users.suspended_until <= now()))`)
      .orderBy("courses.id", "desc")
      .limit(100)
      .execute();
    return {
      items: rows.map(({ creatorRole, ...r }) => ({
        ...r,
        creatorName: publisherName(creatorRole, r.creatorName),
        creatorAvatarUrl: publisherAvatar(creatorRole, r.creatorAvatarUrl),
        byKlassroot: creatorRole === "admin",
        isMine: r.creatorId === actor.id,
      })),
    } satisfies OutputType;
  });
}