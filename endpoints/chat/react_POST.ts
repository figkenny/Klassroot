import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { loadChatMessage, publishMessageUpdate } from "../../helpers/chatMessages";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./react_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const found = await loadChatMessage(input.messageId);
    // only the two people in the conversation can see or react to it
    if (!found || (found.row.senderId !== actor.id && found.row.recipientId !== actor.id)) throw new HttpError(404, "That message was not found");
    if (found.row.deletedAt) throw new HttpError(409, "That message was deleted");

    const mine = await db
      .selectFrom("messageReactions")
      .select("emoji")
      .where("messageId", "=", input.messageId)
      .where("userId", "=", actor.id)
      .executeTakeFirst();
    if (mine?.emoji === input.emoji) {
      await db.deleteFrom("messageReactions").where("messageId", "=", input.messageId).where("userId", "=", actor.id).execute();
    } else {
      await db
        .insertInto("messageReactions")
        .values({ messageId: input.messageId, userId: actor.id, emoji: input.emoji })
        .onConflict((oc) => oc.columns(["messageId", "userId"]).doUpdateSet({ emoji: input.emoji, createdAt: new Date() }))
        .execute();
    }
    const updated = await loadChatMessage(input.messageId);
    if (!updated) throw new HttpError(404, "That message was not found");
    await publishMessageUpdate(updated.message);
    return { message: updated.message } satisfies OutputType;
  });
}
