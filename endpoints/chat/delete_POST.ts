import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { loadChatMessage, publishMessageUpdate } from "../../helpers/chatMessages";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./delete_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const found = await loadChatMessage(input.messageId);
    if (!found || found.row.senderId !== actor.id) throw new HttpError(404, "That message was not found");
    if (!found.row.deletedAt) {
      await db.updateTable("messages").set({ deletedAt: new Date() }).where("id", "=", input.messageId).execute();
      await db.deleteFrom("messageReactions").where("messageId", "=", input.messageId).execute();
    }
    const updated = await loadChatMessage(input.messageId);
    if (!updated) throw new HttpError(404, "That message was not found");
    await publishMessageUpdate(updated.message);
    return { message: updated.message } satisfies OutputType;
  });
}
