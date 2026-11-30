import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { myRole } from "../../helpers/groups";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./report_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (input.kind === "message") {
      const m = await db.selectFrom("messages").select(["senderId", "recipientId"]).where("id", "=", input.messageId).executeTakeFirst();
      if (!m || (m.senderId !== actor.id && m.recipientId !== actor.id)) throw new HttpError(404, "That message was not found");
      if (m.senderId === actor.id) throw new HttpError(400, "You can't report your own message");
    } else {
      const m = await db.selectFrom("groupMessages").select(["groupId", "senderId"]).where("id", "=", input.messageId).executeTakeFirst();
      if (!m || !(await myRole(m.groupId, actor.id))) throw new HttpError(404, "That message was not found");
      if (m.senderId === actor.id) throw new HttpError(400, "You can't report your own message");
    }

    const r = await db
      .insertInto("chatReports")
      .values({ reporterId: actor.id, kind: input.kind, messageId: input.messageId, reason: input.reason })
      .onConflict((oc) => oc.columns(["reporterId", "kind", "messageId"]).doNothing())
      .returning("id")
      .executeTakeFirst();
    if (r) {
      const admins = await db.selectFrom("users").select("id").where("role", "=", "admin").execute();
      await Promise.all(admins.map((a) => notify(a.id, { type: "chat_report", title: "A chat message was reported", body: input.reason || "Tap to review.", link: "/admin" })));
    }
    return { ok: true } satisfies OutputType;
  });
}
