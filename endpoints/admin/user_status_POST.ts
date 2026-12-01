import { sql } from "kysely";
import { db } from "../../helpers/db";
import { accountState, validSuspensionEnd } from "../../helpers/accountStatus";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./user_status_POST.schema";

// Admin only. Suspend a member or tutor until a chosen time, lift a suspension early, or remove the account for good.
// Removal keeps the money records and the email (so the person can't sign up again) but wipes the name and photo,
// signs the person out everywhere and closes their classes to new students.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    if (input.userId === actor.id) throw new HttpError(400, "You can't do this to your own account.");
    const target = await db
      .selectFrom("users")
      .select(["id", "email", "displayName", "role", "suspendedUntil", "removedAt"])
      .where("id", "=", input.userId)
      .executeTakeFirst();
    if (!target) throw new HttpError(404, "Member not found");
    if (target.role === "admin") throw new HttpError(403, "Admin accounts can't be suspended or removed here.");
    const state = accountState(target);
    if (state === "removed") throw new HttpError(409, "This account has already been removed.");

    if (input.action === "suspend") {
      const until = new Date(input.until);
      if (!validSuspensionEnd(until)) throw new HttpError(400, "Choose an end time in the future, no more than 2 years away.");
      await db.transaction().execute(async (trx) => {
        await trx
          .updateTable("users")
          .set({ suspendedUntil: until, suspendedAt: new Date(), suspensionReason: input.reason })
          .where("id", "=", target.id)
          .execute();
        await trx.deleteFrom("sessions").where("userId", "=", target.id).execute();
        await logAudit(trx, {
          actorId: actor.id,
          action: "user_suspended",
          targetType: "user",
          targetId: target.id,
          detail: `${target.email} until ${until.toISOString()}: ${input.reason}`.slice(0, 300),
        });
      });
      await notify(target.id, {
        type: "account",
        title: "Your account was suspended",
        body: `Until ${until.toLocaleDateString("en-NG", { timeZone: "Africa/Lagos" })}. Reason: ${input.reason}`.slice(0, 200),
      });
      return { ok: true, state: "suspended" } satisfies OutputType;
    }

    if (input.action === "lift") {
      if (state !== "suspended") throw new HttpError(409, "This account isn't suspended.");
      await db.transaction().execute(async (trx) => {
        await trx.updateTable("users").set({ suspendedUntil: null, suspensionReason: null }).where("id", "=", target.id).execute();
        await logAudit(trx, { actorId: actor.id, action: "user_unsuspended", targetType: "user", targetId: target.id, detail: target.email });
      });
      await notify(target.id, { type: "account", title: "Your suspension has been lifted", body: "You can use Klassroot again." });
      return { ok: true, state: "active" } satisfies OutputType;
    }

    // ── remove for good ──
    if (input.confirmEmail.toLowerCase() !== target.email.toLowerCase()) {
      throw new HttpError(400, "The email you typed doesn't match this member's email.");
    }
    const pending = await db
      .selectFrom("withdrawals")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("userId", "=", target.id)
      .where("status", "=", "pending")
      .executeTakeFirstOrThrow();
    if (pending.n > 0) throw new HttpError(409, "This member has a withdrawal waiting. Pay or reject it first, then remove the account.");
    const live = await db
      .selectFrom("classrooms")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("tutorId", "=", target.id)
      .where("status", "=", "published")
      .where(sql<boolean>`(classrooms.duration_minutes = 0 or classrooms.starts_at + (classrooms.duration_minutes * interval '1 minute') > now())`)
      .where(sql<boolean>`exists (select 1 from classroom_enrollments e where e.classroom_id = classrooms.id)`)
      .executeTakeFirstOrThrow();
    if (live.n > 0) {
      throw new HttpError(409, `This tutor has ${live.n} upcoming class${live.n === 1 ? "" : "es"} with paid students. Refund those students first (Refunds tab), then remove the account.`);
    }

    await db.transaction().execute(async (trx) => {
      await trx
        .updateTable("users")
        .set({
          removedAt: new Date(),
          removalReason: input.reason,
          suspendedUntil: null,
          displayName: "Removed user",
          avatarUrl: null,
        })
        .where("id", "=", target.id)
        .execute();
      await trx.deleteFrom("sessions").where("userId", "=", target.id).execute();
      await trx.deleteFrom("supportAgents").where("userId", "=", target.id).execute();
      await trx.deleteFrom("financeTeam").where("userId", "=", target.id).execute();
      await trx.updateTable("classrooms").set({ status: "closed" }).where("tutorId", "=", target.id).where("status", "=", "published").execute();
      await logAudit(trx, {
        actorId: actor.id,
        action: "user_removed",
        targetType: "user",
        targetId: target.id,
        detail: `${target.email} (was ${target.displayName}): ${input.reason}`.slice(0, 300),
      });
    });
    return { ok: true, state: "removed" } satisfies OutputType;
  });
}
