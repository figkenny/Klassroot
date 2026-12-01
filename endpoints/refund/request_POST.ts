import { sql } from "kysely";
import { db } from "../../helpers/db";
import { classRefundEligible, courseRefundEligible, COURSE_REFUND_DAYS } from "../../helpers/classroomRules";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./request_POST.schema";

// A student asks for their money back. Eligibility is checked here; an admin makes the final decision.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const open = await db
      .selectFrom("refundRequests")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("studentId", "=", actor.id)
      .where("status", "=", "pending")
      .executeTakeFirstOrThrow();
    if (open.n >= 5) throw new HttpError(429, "You already have several refund requests waiting. Please wait for a decision.");

    let enrollmentId: number;
    let title: string;
    let amountKobo: number;
    if (input.kind === "class") {
      const e = await db
        .selectFrom("classroomEnrollments")
        .innerJoin("classrooms", "classrooms.id", "classroomEnrollments.classroomId")
        .select(["classroomEnrollments.id", "classroomEnrollments.priceKobo", "classrooms.title", "classrooms.startsAt"])
        .where("classroomEnrollments.classroomId", "=", input.targetId)
        .where("classroomEnrollments.studentId", "=", actor.id)
        .executeTakeFirst();
      if (!e) throw new HttpError(404, "You're not enrolled in that class.");
      if (e.priceKobo <= 0) throw new HttpError(400, "That class was free, so there is nothing to refund.");
      if (!classRefundEligible(e.startsAt)) throw new HttpError(400, "Refunds for a class can only be requested before it starts.");
      enrollmentId = e.id;
      title = e.title;
      amountKobo = e.priceKobo;
    } else {
      const e = await db
        .selectFrom("courseEnrollments")
        .innerJoin("courses", "courses.id", "courseEnrollments.courseId")
        .select([
          "courseEnrollments.id",
          "courseEnrollments.priceKobo",
          "courseEnrollments.examPaid",
          "courseEnrollments.createdAt",
          "courses.title",
          sql<number>`(select count(*)::int from exam_attempts a where a.enrollment_id = course_enrollments.id)`.as("attempts"),
        ])
        .where("courseEnrollments.courseId", "=", input.targetId)
        .where("courseEnrollments.studentId", "=", actor.id)
        .executeTakeFirst();
      if (!e) throw new HttpError(404, "You're not enrolled in that course.");
      if (e.priceKobo <= 0) throw new HttpError(400, "That course was free, so there is nothing to refund.");
      if (!courseRefundEligible({ boughtAt: e.createdAt, examPaid: e.examPaid, attempts: e.attempts })) {
        throw new HttpError(
          400,
          `Course refunds can be requested within ${COURSE_REFUND_DAYS} days of buying, before you pay for or take the exam.`
        );
      }
      enrollmentId = e.id;
      title = e.title;
      amountKobo = e.priceKobo;
    }

    try {
      await db
        .insertInto("refundRequests")
        .values({ studentId: actor.id, kind: input.kind, targetId: input.targetId, enrollmentId, title, amountKobo, reason: input.reason })
        .execute();
    } catch (e) {
      if (e instanceof Error && e.message.includes("refund_requests_pending_uidx")) {
        throw new HttpError(409, "You've already asked for a refund for this. We're reviewing it.");
      }
      throw e;
    }
    const admins = await db.selectFrom("users").select("id").where("role", "=", "admin").execute();
    for (const a of admins) {
      await notify(a.id, { type: "refund_request", title: "New refund request", body: `${actor.displayName}: ${title}`, link: "/admin" });
    }
    return { ok: true } satisfies OutputType;
  });
}