import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { refundClassEnrollment } from "../../helpers/refundEnrollment";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./remove_student_POST.schema";

// A tutor removes a student from their class. The student is always refunded in full, so removing someone never
// means keeping their money. Their seat is freed straight away.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const info = await db.transaction().execute(async (trx) => {
      const cls = await trx.selectFrom("classrooms").select(["id", "tutorId"]).where("id", "=", input.classId).forUpdate().executeTakeFirst();
      if (!cls || cls.tutorId !== actor.id) throw new HttpError(404, "Class not found");
      const enrollment = await trx
        .selectFrom("classroomEnrollments")
        .select("id")
        .where("classroomId", "=", cls.id)
        .where("studentId", "=", input.studentId)
        .executeTakeFirst();
      if (!enrollment) throw new HttpError(404, "That student isn't in this class.");
      return refundClassEnrollment(trx, enrollment.id);
    });
    await notify(info.studentId, {
      type: "class_removed",
      title: "You were removed from a class",
      body:
        `You were removed from "${info.title}"` +
        (info.amountKobo > 0 ? " and your payment was refunded to your balance." : ".") +
        (input.reason ? ` Reason: ${input.reason}` : ""),
      link: "/dashboard",
    });
    return { refundedKobo: info.amountKobo } satisfies OutputType;
  });
}