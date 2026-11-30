import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { publisherAvatar, publisherName } from "../../helpers/publicName";
import type { OutputType } from "./list_GET.schema";

// Upcoming and in-progress classes anyone can browse. The join link stays hidden until a student has paid.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const rows = await db
      .selectFrom("classrooms")
      .innerJoin("users", "users.id", "classrooms.tutorId")
      .select([
        "classrooms.id",
        "classrooms.title",
        "classrooms.description",
        "classrooms.subject",
        "classrooms.priceKobo",
        "classrooms.capacity",
        "classrooms.startsAt",
        "classrooms.durationMinutes",
        "classrooms.joinLink",
        "classrooms.status",
        "classrooms.enrollUntil",
        "classrooms.tutorId",
        "users.displayName as tutorName",
        "users.avatarUrl as tutorAvatarUrl",
        "users.role as tutorRole",
        sql<number>`(select count(*)::int from classroom_enrollments e where e.classroom_id = classrooms.id)`.as("enrolled"),
        sql<boolean>`exists (select 1 from classroom_enrollments e where e.classroom_id = classrooms.id and e.student_id = ${actor.id})`.as("isEnrolled"),
      ])
      .where("classrooms.status", "=", "published")
      // a suspended or removed tutor's classes are hidden from the list
      .where(sql<boolean>`(users.removed_at is null and (users.suspended_until is null or users.suspended_until <= now()))`)
      // Open classes stay listed until the tutor closes them or every seat is taken. Upcoming ones come first.
      .orderBy(sql`(classrooms.duration_minutes > 0 and classrooms.starts_at + (classrooms.duration_minutes * interval '1 minute') <= now())`)
      .orderBy("classrooms.startsAt")
      .limit(100)
      .execute();
    return {
      items: rows.map((r) => {
        const isMine = r.tutorId === actor.id;
        return {
          id: r.id,
          title: r.title,
          description: r.description,
          subject: r.subject,
          priceKobo: r.priceKobo,
          capacity: r.capacity,
          enrolled: r.enrolled,
          seatsLeft: r.capacity > 0 ? Math.max(0, r.capacity - r.enrolled) : -1,
          startsAt: new Date(r.startsAt).toISOString(),
          durationMinutes: r.durationMinutes,
          tutorId: r.tutorId,
          tutorName: publisherName(r.tutorRole, r.tutorName),
          tutorAvatarUrl: publisherAvatar(r.tutorRole, r.tutorAvatarUrl),
          byKlassroot: r.tutorRole === "admin",
          isMine,
          isEnrolled: r.isEnrolled,
          status: r.status,
          enrollUntil: r.enrollUntil ? new Date(r.enrollUntil).toISOString() : null,
          joinLink: isMine || r.isEnrolled ? r.joinLink : null,
        };
      }),
    } satisfies OutputType;
  });
}