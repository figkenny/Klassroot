import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { loadGroupMessage, publishGroupMessage, requireMember } from "../../helpers/groups";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./message_POST.schema";

const EDIT_WINDOW_MS = 24 * 3600_000;

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const found = await loadGroupMessage(input.messageId);
    if (!found) throw new HttpError(404, "That message was not found");
    const role = await requireMember(found.row.groupId, actor.id);
    const mine = found.row.senderId === actor.id;
    if (found.row.deletedAt) throw new HttpError(409, "That message was deleted");

    if (input.action === "edit") {
      if (!mine) throw new HttpError(403, "You can only edit your own messages");
      if (!input.body) throw new HttpError(400, "A message can't be empty");
      if (Date.now() - new Date(found.row.createdAt).getTime() > EDIT_WINDOW_MS) throw new HttpError(409, "Messages can only be edited within 24 hours");
      await db.updateTable("groupMessages").set({ body: input.body, editedAt: new Date() }).where("id", "=", input.messageId).execute();
    } else {
      if (!mine && role !== "admin") throw new HttpError(403, "Only the sender or a group admin can delete this");
      await db.updateTable("groupMessages").set({ deletedAt: new Date() }).where("id", "=", input.messageId).execute();
    }
    const updated = await loadGroupMessage(input.messageId);
    if (!updated) throw new HttpError(404, "That message was not found");
    await publishGroupMessage(found.row.groupId, updated.message);
    return { message: updated.message } satisfies OutputType;
  });
}
