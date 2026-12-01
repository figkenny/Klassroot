import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./read_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await db
      .updateTable("messages")
      .set({ readAt: new Date() })
      .where("senderId", "=", input.withUserId)
      .where("recipientId", "=", actor.id)
      .where("readAt", "is", null)
      .execute();
    return { ok: true } satisfies OutputType;
  });
}