import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./tutor_grant_POST.schema";

// Admin: make a member a fully active tutor straight away (no application, course or fee), or take tutor status away.
// The member is treated like the tutors approved before onboarding existed, so every tutor benefit works at once.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const u = await db.selectFrom("users").select(["id", "displayName", "role"]).where("email", "=", input.email).executeTakeFirst();
    if (!u) throw new HttpError(404, "No member has that email address.");
    if (u.role === "admin") throw new HttpError(400, "Admin accounts do not need tutor status.");

    await db.transaction().execute(async (trx) => {
      const existing = await trx.selectFrom("tutorApplications").select(["id"]).where("userId", "=", u.id).orderBy("id", "desc").forUpdate().executeTakeFirst();
      const now = new Date();
      if (input.action === "grant") {
        if (existing) {
          await trx
            .updateTable("tutorApplications")
            .set({ status: "approved", grandfathered: true, reviewedBy: actor.id, reviewedAt: now, adminNote: "Made a tutor by an admin" })
            .where("id", "=", existing.id)
            .execute();
        } else {
          await trx
            .insertInto("tutorApplications")
            .values({
              userId: u.id,
              headline: "Tutor added by Klassroot",
              bio: "Made a tutor directly by a Klassroot admin.",
              subjects: "General",
              experienceYears: 0,
              cvKey: "admin-granted",
              cvName: "Added by admin",
              status: "approved",
              grandfathered: true,
              reviewedBy: actor.id,
              reviewedAt: now,
              adminNote: "Made a tutor by an admin",
            })
            .execute();
        }
      } else {
        if (!existing) throw new HttpError(404, "This member is not a tutor.");
        await trx
          .updateTable("tutorApplications")
          .set({ status: "rejected", grandfathered: false, reviewedBy: actor.id, reviewedAt: now, adminNote: "Tutor status removed by an admin" })
          .where("id", "=", existing.id)
          .execute();
      }
      await logAudit(trx, {
        actorId: actor.id,
        action: input.action === "grant" ? "tutor.granted" : "tutor.removed",
        targetType: "user",
        targetId: u.id,
        detail: input.email,
      });
    });

    if (input.action === "grant") {
      await notify(u.id, {
        type: "tutor_decision",
        title: "You are now a Klassroot tutor",
        body: "You can open paid classes and publish courses. Click Teach on your dashboard to get started.",
        link: "/dashboard",
      });
    }
    return { ok: true, name: u.displayName } satisfies OutputType;
  });
}
