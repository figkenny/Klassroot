import { publish } from "@floot/realtime";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { channels } from "../../helpers/realtimeChannels";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./reschedule_POST.schema";

// A tutor can move their class to a new date and time. Students who already joined keep their seat; each of them
// is notified, and a post is added to the class discussion board so everyone sees the new time.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const startsAt = new Date(input.startsAt);
    if (!(startsAt.getTime() > Date.now() + 5 * 60 * 1000)) {
      throw new HttpError(400, "Choose a new start time at least 5 minutes from now.");
    }
    const cls = await db
      .selectFrom("classrooms")
      .select(["id", "tutorId", "title"])
      .where("id", "=", input.classId)
      .executeTakeFirst();
    if (!cls || cls.tutorId !== actor.id) throw new HttpError(404, "Class not found");

    await db
      .updateTable("classrooms")
      .set({
        startsAt,
        durationMinutes: input.durationMinutes,
        joinLink: input.joinLink ? input.joinLink : undefined,
        enrollUntil: input.enrollUntil === undefined ? undefined : input.enrollUntil === null ? null : new Date(input.enrollUntil),
      })
      .where("id", "=", cls.id)
      .execute();

    const when = startsAt.toLocaleString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Africa/Lagos",
    });
    const students = await db.selectFrom("classroomEnrollments").select("studentId").where("classroomId", "=", cls.id).execute();
    if (students.length > 0) {
      await db
        .insertInto("notifications")
        .values(
          students.map((s) => ({
            userId: s.studentId,
            type: "class_rescheduled",
            title: `Class rescheduled: ${cls.title}`.slice(0, 100),
            body: `New time: ${when} (Nigeria time).`,
            link: "/dashboard",
          }))
        )
        .execute();
    }
    // visible to everyone on the class board
    await db
      .insertInto("classroomPosts")
      .values({
        classroomId: cls.id,
        authorId: actor.id,
        body: `This class has been rescheduled. New time: ${when} (Nigeria time), ${input.durationMinutes} minutes.`,
      })
      .execute();
    const pushed = await publish(channels.classroom(cls.id), { kind: "board" });
    if (!pushed.ok) console.error("board publish failed", pushed.error);
    return { ok: true } satisfies OutputType;
  });
}
