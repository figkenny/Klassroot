import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { loadChatMessage, publishMessageUpdate } from "../../helpers/chatMessages";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./edit_POST.schema";

const EDIT_WINDOW_MS = 24 * 3600_000;

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const found = await loadChatMessage(input.messageId);
    if (!found || found.row.senderId !== actor.id) throw new HttpError(404, "That message was not found");
    if (found.row.deletedAt) throw new HttpError(409, "That message was deleted");
    if (Date.now() - new Date(found.row.createdAt).getTime() > EDIT_WINDOW_MS) throw new HttpError(409, "Messages can only be edited within 24 hours");
    if (found.row.body === input.body) return { message: found.message } satisfies OutputType;

    await db.updateTable("messages").set({ body: input.body, editedAt: new Date() }).where("id", "=", input.messageId).execute();
    const updated = await loadChatMessage(input.messageId);
    if (!updated) throw new HttpError(404, "That message was not found");
    await publishMessageUpdate(updated.message);
    return { message: updated.message } satisfies OutputType;
  });
}
