import { randomBytes } from "crypto";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { hashResetToken, safeOrigin } from "../../helpers/passwordReset";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./user_reset_link_POST.schema";

const HOURS = 24;

// Admin makes a one-time password-reset link for a member (to send them by WhatsApp or SMS, for example when reset emails
// are not reaching them). The link works once and expires in 24 hours. The password itself is never seen by the admin.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const user = await db.selectFrom("users").select(["id", "displayName", "role"]).where("id", "=", input.userId).executeTakeFirst();
    if (!user) throw new HttpError(404, "Member not found");
    if (user.role === "admin") throw new HttpError(400, "A reset link can't be made for an admin account here.");
    const token = randomBytes(32).toString("hex");
    const now = new Date();
    await db.transaction().execute(async (trx) => {
      await trx.updateTable("passwordResets").set({ usedAt: now }).where("userId", "=", user.id).where("usedAt", "is", null).execute();
      await trx.insertInto("passwordResets").values({ userId: user.id, tokenHash: hashResetToken(token), expiresAt: new Date(now.getTime() + HOURS * 3600_000) }).execute();
    });
    await logAudit(db, { actorId: actor.id, action: "admin_reset_link", targetType: "user", targetId: user.id, detail: `Reset link made for ${user.displayName}` });
    return { link: `${safeOrigin(request)}/reset-password?token=${token}`, expiresInHours: HOURS, name: user.displayName } satisfies OutputType;
  });
}