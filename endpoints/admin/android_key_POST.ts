import { compare } from "bcryptjs";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./android_key_POST.schema";

// The Android app's signing key, for the admin only. Opening it needs the admin's own password again (so a left-open phone
// can't reveal it), wrong tries are limited, and every successful or failed attempt is written to the audit log.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const recentFails = await db
      .selectFrom("auditLogs")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("actorId", "=", actor.id)
      .where("action", "=", "android_key_denied")
      .where("createdAt", ">", new Date(Date.now() - 15 * 60_000))
      .executeTakeFirstOrThrow();
    if (recentFails.n >= 5) throw new HttpError(429, "Too many wrong passwords. Please wait 15 minutes and try again.");

    const row = await db.selectFrom("userPasswords").select("passwordHash").where("userId", "=", actor.id).executeTakeFirst();
    const ok = !!row && (await compare(input.password, row.passwordHash));
    if (!ok) {
      await logAudit(db, { actorId: actor.id, action: "android_key_denied", targetType: "secret", targetId: 0, detail: "wrong password" });
      throw new HttpError(403, "That isn't your password.");
    }

    const secrets = await db.selectFrom("adminSecrets").select(["name", "value"]).where("name", "in", ["android_keystore_b64", "android_key_password"]).execute();
    const get = (n: string) => secrets.find((s) => s.name === n)?.value;
    const keystore = get("android_keystore_b64");
    const password = get("android_key_password");
    if (!keystore || !password) throw new HttpError(404, "The signing key isn't stored yet.");

    await logAudit(db, { actorId: actor.id, action: "android_key_viewed", targetType: "secret", targetId: 0, detail: "Android signing key opened" });
    return {
      keystoreBase64: keystore,
      storePassword: password,
      keyPassword: password,
      alias: "klassroot",
      packageName: "com.klassroot.www.twa",
      fingerprint: "38:7D:C1:92:E3:B6:CA:CD:5A:CC:D6:F9:95:84:C1:47:C6:EC:B7:31:01:20:0A:D4:57:7E:30:42:5E:20:02:C8",
    } satisfies OutputType;
  });
}