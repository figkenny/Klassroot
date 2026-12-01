import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./tutor_decide_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const app = await db.transaction().execute(async (trx) => {
      const a = await trx
        .selectFrom("tutorApplications")
        .select(["id", "userId", "status"])
        .where("id", "=", input.id)
        .forUpdate()
        .executeTakeFirst();
      if (!a) throw new HttpError(404, "Application not found");
      if (a.status !== "pending") throw new HttpError(409, "This application was already decided");
      await trx
        .updateTable("tutorApplications")
        .set({
          status: input.approve ? "approved" : "rejected",
          adminNote: input.note || null,
          reviewedBy: actor.id,
          reviewedAt: new Date(),
        })
        .where("id", "=", a.id)
        .execute();
      await logAudit(trx, {
        actorId: actor.id,
        action: input.approve ? "tutor.approved" : "tutor.rejected",
        targetType: "tutor_application",
        targetId: a.id,
        detail: `user ${a.userId}${input.note ? `: ${input.note}` : ""}`,
      });
      return a;
    });
    await notify(app.userId, {
      type: "tutor_decision",
      title: input.approve ? "You're approved to teach" : "Tutor application not approved",
      body: input.approve
        ? "Congratulations! Next, take the free Introduction to Desktop Publishing course and pass its exam. Open the Classes tab, then Teach, to begin."
        : `Your application was not approved. ${input.note}`,
      link: "/dashboard",
    });
    return { ok: true } satisfies OutputType;
  });
}