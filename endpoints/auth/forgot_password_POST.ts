import { randomBytes } from "crypto";
import { sendEmail } from "@floot/email";
import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { EMAIL_FROM, hashResetToken, MAX_RESETS_PER_HOUR, RESET_TTL_MS, resetEmail, safeOrigin } from "../../helpers/passwordReset";
import { schema } from "./forgot_password_POST.schema";

const MESSAGE = "If an account exists for that email, we've sent a link to reset the password. It works for 1 hour. Check your spam folder too.";
const json = (data: unknown, status = 200) => new Response(superjson.stringify(data), { status, headers: { "Content-Type": "application/json" } });

// Always answers the same way, whether or not the email has an account, so nobody can use this to find out who is registered.
export async function handle(request: Request) {
  let email: string;
  try {
    email = schema.parse(superjson.parse(await request.text())).email.toLowerCase();
  } catch {
    return json({ message: "Enter the email you registered with." }, 400);
  }
  try {
    const user = await db
      .selectFrom("users")
      .select(["id", "displayName", "email"])
      .where(sql<boolean>`lower(email) = ${email}`)
      .executeTakeFirst();
    if (user) {
      const recent = await db
        .selectFrom("passwordResets")
        .select(sql<number>`count(*)::int`.as("n"))
        .where("userId", "=", user.id)
        .where("createdAt", ">", new Date(Date.now() - 60 * 60 * 1000))
        .executeTakeFirstOrThrow();
      if (recent.n < MAX_RESETS_PER_HOUR) {
        const token = randomBytes(32).toString("hex");
        const now = new Date();
        await db.transaction().execute(async (trx) => {
          // only the newest link works
          await trx.updateTable("passwordResets").set({ usedAt: now }).where("userId", "=", user.id).where("usedAt", "is", null).execute();
          await trx.insertInto("passwordResets").values({ userId: user.id, tokenHash: hashResetToken(token), expiresAt: new Date(now.getTime() + RESET_TTL_MS) }).execute();
        });
        const link = `${safeOrigin(request)}/reset-password?token=${token}`;
        const mail = resetEmail(user.displayName, link);
        const sent = await sendEmail({ from: EMAIL_FROM, to: user.email, subject: mail.subject, html: mail.html, text: mail.text });
        if (!sent.ok) console.error("password reset email failed:", sent.error.code, sent.error.message);
      }
    }
  } catch (e) {
    console.error("forgot password error", e);
  }
  return json({ ok: true, message: MESSAGE });
}