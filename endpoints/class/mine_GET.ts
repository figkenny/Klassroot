import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { publisherAvatar, publisherName } from "../../helpers/publicName";
import type { ClassItem } from "../../helpers/classTypes";
import type { OutputType } from "./mine_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const base = db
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
        sql<number>`(select coalesce(sum(e.tutor_kobo), 0)::int from classroom_enrollments e where e.classroom_id = classrooms.id)`.as("earnedKobo"),
      ]);

    const [learning, teaching] = await Promise.all([
      base
        .where(sql<boolean>`exists (select 1 from classroom_enrollments e where e.classroom_id = classrooms.id and e.student_id = ${actor.id})`)
        .orderBy("classrooms.startsAt", "desc")
        .limit(50)
        .execute(),
      base.where("classrooms.tutorId", "=", actor.id).orderBy("classrooms.startsAt", "desc").limit(50).execute(),
    ]);

    const toItem = (r: (typeof learning)[number], isMine: boolean, isEnrolled: boolean): ClassItem => ({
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
      isEnrolled,
      status: r.status,
      enrollUntil: r.enrollUntil ? new Date(r.enrollUntil).toISOString() : null,
      joinLink: r.joinLink,
    });

    return {
      learning: learning.map((r) => toItem(r, false, true)),
      teaching: teaching.map((r) => ({ ...toItem(r, true, false), earnedKobo: r.earnedKobo })),
    } satisfies OutputType;
  });
}