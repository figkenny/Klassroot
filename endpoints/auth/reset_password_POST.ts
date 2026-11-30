import { sendEmail } from "@floot/email";
import superjson from "superjson";
import { db } from "../../helpers/db";
import { generatePasswordHash } from "../../helpers/generatePasswordHash";
import { notify } from "../../helpers/notify";
import { EMAIL_FROM, hashResetToken, passwordChangedEmail } from "../../helpers/passwordReset";
import { schema } from "./reset_password_POST.schema";

const json = (data: unknown, status = 200) => new Response(superjson.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const BAD_LINK = "This reset link is invalid or has expired. Please request a new one.";

// Chooses a new password with a valid, unused, unexpired link. The link works once; afterwards every device is signed out
// and any sign-in lockout is cleared.
export async function handle(request: Request) {
  let token: string;
  let password: string;
  try {
    ({ token, password } = schema.parse(superjson.parse(await request.text())));
  } catch (e) {
    return json({ message: e instanceof Error && e.message.includes("8 characters") ? "Password must be at least 8 characters." : BAD_LINK }, 400);
  }
  try {
    const now = new Date();
    const row = await db
      .selectFrom("passwordResets")
      .select(["id", "userId"])
      .where("tokenHash", "=", hashResetToken(token))
      .where("usedAt", "is", null)
      .where("expiresAt", ">", now)
      .executeTakeFirst();
    if (!row) return json({ message: BAD_LINK }, 400);

    const passwordHash = await generatePasswordHash(password);
    const user = await db.transaction().execute(async (trx) => {
      // claim the link first: if two requests race, only one gets it
      const claimed = await trx.updateTable("passwordResets").set({ usedAt: now }).where("id", "=", row.id).where("usedAt", "is", null).returning("id").executeTakeFirst();
      if (!claimed) return null;
      const u = await trx.selectFrom("users").select(["id", "displayName", "email"]).where("id", "=", row.userId).executeTakeFirst();
      if (!u) return null;
      const updated = await trx.updateTable("userPasswords").set({ passwordHash }).where("userId", "=", u.id).executeTakeFirst();
      if (Number(updated.numUpdatedRows) === 0) await trx.insertInto("userPasswords").values({ userId: u.id, passwordHash }).execute();
      await trx.updateTable("passwordResets").set({ usedAt: now }).where("userId", "=", u.id).where("usedAt", "is", null).execute();
      await trx.deleteFrom("sessions").where("userId", "=", u.id).execute();
      await trx.deleteFrom("loginAttempts").where("email", "=", u.email.toLowerCase()).execute();
      return u;
    });
    if (!user) return json({ message: BAD_LINK }, 400);

    await notify(user.id, { type: "security", title: "Your password was changed", body: "If this wasn't you, reset your password again and contact support.", link: "/login" }).catch(() => {});
    const mail = passwordChangedEmail(user.displayName);
    const sent = await sendEmail({ from: EMAIL_FROM, to: user.email, subject: mail.subject, html: mail.html, text: mail.text });
    if (!sent.ok) console.error("password changed email failed:", sent.error.code);
    return json({ ok: true });
  } catch (e) {
    console.error("reset password error", e);
    return json({ message: "Could not change the password. Please try again." }, 500);
  }
}