import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./students_GET.schema";

// The class roster, for the tutor who teaches it.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const cls = await db.selectFrom("classrooms").select(["id", "tutorId"]).where("id", "=", input.classId).executeTakeFirst();
    if (!cls || (cls.tutorId !== actor.id && actor.role !== "admin")) throw new HttpError(404, "Class not found");
    const rows = await db
      .selectFrom("classroomEnrollments")
      .innerJoin("users", "users.id", "classroomEnrollments.studentId")
      .select([
        "classroomEnrollments.studentId",
        "users.displayName as name",
        "users.avatarUrl",
        "classroomEnrollments.priceKobo as paidKobo",
        "classroomEnrollments.createdAt",
      ])
      .where("classroomEnrollments.classroomId", "=", cls.id)
      .orderBy("classroomEnrollments.id")
      .limit(1000)
      .execute();
    return {
      items: rows.map((r) => ({
        studentId: r.studentId,
        name: r.name,
        avatarUrl: r.avatarUrl,
        paidKobo: r.paidKobo,
        joinedAt: new Date(r.createdAt).toISOString(),
      })),
    } satisfies OutputType;
  });
}