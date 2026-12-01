import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { loadGroupMessage, publishGroupMessage, requireMember } from "../../helpers/groups";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./react_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const found = await loadGroupMessage(input.messageId);
    if (!found) throw new HttpError(404, "That message was not found");
    await requireMember(found.row.groupId, actor.id);
    if (found.row.deletedAt) throw new HttpError(409, "That message was deleted");

    const mine = await db.selectFrom("groupMessageReactions").select("emoji").where("messageId", "=", input.messageId).where("userId", "=", actor.id).executeTakeFirst();
    if (mine?.emoji === input.emoji) {
      await db.deleteFrom("groupMessageReactions").where("messageId", "=", input.messageId).where("userId", "=", actor.id).execute();
    } else {
      await db
        .insertInto("groupMessageReactions")
        .values({ messageId: input.messageId, userId: actor.id, emoji: input.emoji })
        .onConflict((oc) => oc.columns(["messageId", "userId"]).doUpdateSet({ emoji: input.emoji, createdAt: new Date() }))
        .execute();
    }
    const updated = await loadGroupMessage(input.messageId);
    if (!updated) throw new HttpError(404, "That message was not found");
    await publishGroupMessage(found.row.groupId, updated.message);
    return { message: updated.message } satisfies OutputType;
  });
}
