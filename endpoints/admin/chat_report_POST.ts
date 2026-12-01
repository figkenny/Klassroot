import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { loadChatMessage, publishMessageUpdate } from "../../helpers/chatMessages";
import { loadGroupMessage, publishGroupMessage } from "../../helpers/groups";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./chat_report_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const report = await db.selectFrom("chatReports").selectAll().where("id", "=", input.reportId).executeTakeFirst();
    if (!report) throw new HttpError(404, "That report was not found");

    if (input.action === "remove") {
      if (report.kind === "message") {
        await db.updateTable("messages").set({ deletedAt: new Date() }).where("id", "=", report.messageId).where("deletedAt", "is", null).execute();
        await db.deleteFrom("messageReactions").where("messageId", "=", report.messageId).execute();
        const m = await loadChatMessage(report.messageId);
        if (m) await publishMessageUpdate(m.message);
      } else {
        await db.updateTable("groupMessages").set({ deletedAt: new Date() }).where("id", "=", report.messageId).where("deletedAt", "is", null).execute();
        const m = await loadGroupMessage(report.messageId);
        if (m) await publishGroupMessage(m.row.groupId, m.message);
      }
      await db
        .updateTable("chatReports")
        .set({ status: "removed", resolvedBy: actor.id, resolvedAt: new Date() })
        .where("kind", "=", report.kind)
        .where("messageId", "=", report.messageId)
        .where("status", "=", "open")
        .execute();
    } else {
      await db.updateTable("chatReports").set({ status: "dismissed", resolvedBy: actor.id, resolvedAt: new Date() }).where("id", "=", report.id).execute();
    }
    await logAudit(db, { actorId: actor.id, action: `chat.report_${input.action}`, targetType: report.kind, targetId: String(report.messageId), detail: report.reason || undefined });
    return { ok: true } satisfies OutputType;
  });
}
