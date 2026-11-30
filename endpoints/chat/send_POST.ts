import { publish } from "@floot/realtime";
import { assertPhotoAllowed, assertVideoStored } from "../../helpers/moderateMedia";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { loadChatMessage } from "../../helpers/chatMessages";
import { HttpError } from "../../helpers/HttpError";
import { channels } from "../../helpers/realtimeChannels";
import type { ChatInboxEvent } from "../../helpers/chatTypes";
import { runEndpoint } from "../../helpers/runEndpoint";
import { getAliases, shownName } from "../../helpers/aliases";
import { schema, type OutputType } from "./send_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (input.toUserId === actor.id) throw new HttpError(400, "You can't message yourself");

    // Abuse prevention: no more than 12 messages in 10 seconds
    const burst = await db
      .selectFrom("messages")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("senderId", "=", actor.id)
      .where("createdAt", ">", new Date(Date.now() - 10_000))
      .executeTakeFirstOrThrow();
    if (burst.n >= 12) throw new HttpError(429, "You're sending messages too fast. Please slow down.");

    const recipient = await db
      .selectFrom("users")
      .select(["id", "role"])
      .where("id", "=", input.toUserId)
      .executeTakeFirst();
    if (!recipient) throw new HttpError(404, "That person was not found");

    // Photos and videos must be the sender's own uploads, and are checked for adult content before anything is sent
    if (input.photoKey) await assertPhotoAllowed(input.photoKey, actor.id, "photo");
    if (input.videoKey) {
      await assertVideoStored(input.videoKey, actor.id);
      await assertPhotoAllowed(input.scanKey as string, actor.id, "video");
    }

    // A reply must answer a message of this same conversation
    if (input.replyToId) {
      const target = await db
        .selectFrom("messages")
        .select("id")
        .where("id", "=", input.replyToId)
        .where(sql<boolean>`((sender_id = ${actor.id} and recipient_id = ${recipient.id}) or (sender_id = ${recipient.id} and recipient_id = ${actor.id}))`)
        .executeTakeFirst();
      if (!target) throw new HttpError(400, "The message you are replying to was not found");
    }

    const row = await db
      .insertInto("messages")
      .values({
        senderId: actor.id,
        recipientId: recipient.id,
        body: input.body,
        photoKey: input.photoKey ?? null,
        videoKey: input.videoKey ?? null,
        replyToId: input.replyToId ?? null,
      })
      .returning(["id"])
      .executeTakeFirstOrThrow();

    const found = await loadChatMessage(row.id);
    if (!found) throw new HttpError(500, "Could not send the message");
    const message = found.message;
    // the pop-up shows who wrote; an admin's real name is never shown to a member
    const aliases = await getAliases([actor.id]);
    const event: ChatInboxEvent = { kind: "message", message, senderName: shownName(aliases, { id: actor.id, role: actor.role, displayName: actor.displayName }, recipient.role) };

    // Deliver to the recipient, and echo to the sender so their other open tabs stay in sync.
    // A failed push is not fatal: the message is saved and shows up on the next load.
    const results = await Promise.all([
      publish(channels.user(String(recipient.id)), event),
      publish(channels.user(String(actor.id)), event),
    ]);
    for (const r of results) {
      if (!r.ok) console.error("chat publish failed", r.error);
    }

    return { message } satisfies OutputType;
  });
}