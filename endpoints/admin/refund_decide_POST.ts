import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { refundClassEnrollment, refundCourseEnrollment } from "../../helpers/refundEnrollment";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./refund_decide_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const result = await db.transaction().execute(async (trx) => {
      const r = await trx.selectFrom("refundRequests").selectAll().where("id", "=", input.id).forUpdate().executeTakeFirst();
      if (!r) throw new HttpError(404, "Request not found");
      if (r.status !== "pending") throw new HttpError(409, "This request was already decided");

      let note = input.note;
      let approved = input.approve;
      let tutorId: number | null = null;
      if (approved) {
        try {
          const info =
            r.kind === "class" ? await refundClassEnrollment(trx, r.enrollmentId) : await refundCourseEnrollment(trx, r.enrollmentId);
          tutorId = info.tutorId;
        } catch (e) {
          if (e instanceof HttpError && e.status === 404) {
            // the enrollment is already gone (e.g. the tutor removed and refunded the student)
            approved = false;
            note = "This enrollment no longer exists, so there is nothing left to refund.";
          } else {
            throw e;
          }
        }
      }
      await trx
        .updateTable("refundRequests")
        .set({ status: approved ? "approved" : "rejected", adminNote: note || null, decidedBy: actor.id, decidedAt: new Date() })
        .where("id", "=", r.id)
        .execute();
      await logAudit(trx, {
        actorId: actor.id,
        action: approved ? "refund.approved" : "refund.rejected",
        targetType: r.kind,
        targetId: r.targetId,
        detail: `student ${r.studentId}, ${r.amountKobo} kobo${note ? `: ${note}` : ""}`,
      });
      return { r, approved, note, tutorId };
    });
    await notify(result.r.studentId, {
      type: "refund_decision",
      title: result.approved ? "Refund approved" : "Refund request declined",
      body: result.approved
        ? `Your refund for "${result.r.title}" was approved and the money is back in your balance.`
        : `Your refund request for "${result.r.title}" was declined. ${result.note}`,
      link: "/dashboard",
    });
    if (result.approved && result.tutorId) {
      await notify(result.tutorId, {
        type: "refund_decision",
        title: "A student was refunded",
        body: `A refund for "${result.r.title}" was approved. Your earning from that student was taken back.`,
        link: "/dashboard",
      });
    }
    return { ok: true } satisfies OutputType;
  });
}