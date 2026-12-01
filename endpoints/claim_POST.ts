import { randomBytes } from "crypto";
import superjson from "superjson";
import { db } from "../helpers/db";
import { generatePasswordHash } from "../helpers/generatePasswordHash";
import { setServerSession, SessionExpirationSeconds } from "../helpers/getSetServerSession";
import { HttpError } from "../helpers/HttpError";
import { schema, type OutputType } from "./claim_POST.schema";

export async function handle(request: Request) {
  try {
    const input = schema.parse(superjson.parse(await request.text()));
    const passwordHash = await generatePasswordHash(input.password);
    const sessionId = randomBytes(32).toString("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SessionExpirationSeconds * 1000);

    const user = await db.transaction().execute(async (trx) => {
      const invite = await trx
        .selectFrom("invites")
        .select(["id", "email", "displayName"])
        .where("token", "=", input.token)
        .where("claimedUserId", "is", null)
        .forUpdate()
        .executeTakeFirst();
      if (!invite) throw new HttpError(404, "This invite link is invalid or already used");

      const existing = await trx.selectFrom("users").select("id").where("email", "=", invite.email).executeTakeFirst();
      if (existing) throw new HttpError(409, "An account with this email already exists. Please log in.");

      const created = await trx
        .insertInto("users")
        .values({ email: invite.email, displayName: invite.displayName, role: "user", accountType: "worker" })
        .returning(["id", "email", "displayName", "avatarUrl"])
        .executeTakeFirstOrThrow();
      await trx.insertInto("userPasswords").values({ userId: created.id, passwordHash }).execute();
      await trx
        .updateTable("invites")
        .set({ claimedUserId: created.id, claimedAt: now })
        .where("id", "=", invite.id)
        .execute();
      await trx
        .insertInto("sessions")
        .values({ id: sessionId, userId: created.id, createdAt: now, lastAccessed: now, expiresAt })
        .execute();
      return created;
    });

    const response = new Response(
      superjson.stringify({ user: { ...user, role: "user" as const } } satisfies OutputType)
    );
    await setServerSession(response, {
      id: sessionId,
      createdAt: now.getTime(),
      lastAccessed: now.getTime(),
    });
    return response;
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 400;
    const message = e instanceof Error ? e.message : "Could not claim invite";
    return new Response(superjson.stringify({ error: message }), { status });
  }
}