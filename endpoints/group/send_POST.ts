import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { loadGroupMessage, publishGroupMessage, requireMember } from "../../helpers/groups";
import { assertPhotoAllowed, assertVideoStored } from "../../helpers/moderateMedia";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./send_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requireMember(input.groupId, actor.id);

    // Abuse prevention: no more than 12 messages in 10 seconds across chats and groups
    const burst = await db
      .selectFrom("groupMessages")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("senderId", "=", actor.id)
      .where("createdAt", ">", new Date(Date.now() - 10_000))
      .executeTakeFirstOrThrow();
    if (burst.n >= 12) throw new HttpError(429, "You're sending messages too fast. Please slow down.");

    // photos and videos must be the sender's own uploads and are checked for adult content before anything is sent
    if (input.photoKey) await assertPhotoAllowed(input.photoKey, actor.id, "photo");
    if (input.videoKey) {
      await assertVideoStored(input.videoKey, actor.id);
      await assertPhotoAllowed(input.scanKey as string, actor.id, "video");
    }

    if (input.replyToId) {
      const target = await db.selectFrom("groupMessages").select("id").where("id", "=", input.replyToId).where("groupId", "=", input.groupId).executeTakeFirst();
      if (!target) throw new HttpError(400, "The message you are replying to was not found");
    }

    const row = await db
      .insertInto("groupMessages")
      .values({ groupId: input.groupId, senderId: actor.id, body: input.body, photoKey: input.photoKey ?? null, videoKey: input.videoKey ?? null, replyToId: input.replyToId ?? null })
      .returning("id")
      .executeTakeFirstOrThrow();
    const found = await loadGroupMessage(row.id);
    if (!found) throw new HttpError(500, "Could not send the message");
    await publishGroupMessage(input.groupId, found.message);
    return { message: found.message } satisfies OutputType;
  });
}
