import { db } from "../../helpers/db";
import { getChatPhotoUrl } from "../../helpers/getChatPhotoUrl";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { ChatReportRow, OutputType } from "./chat_reports_GET.schema";

// Admin: open reports about chat and group messages (newest first), with the reported media so it can be reviewed.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const reports = await db
      .selectFrom("chatReports")
      .innerJoin("users as reporter", "reporter.id", "chatReports.reporterId")
      .select(["chatReports.id", "chatReports.kind", "chatReports.messageId", "chatReports.reason", "chatReports.createdAt", "reporter.displayName as reporterName"])
      .where("chatReports.status", "=", "open")
      .orderBy("chatReports.id", "desc")
      .limit(100)
      .execute();

    const rows: ChatReportRow[] = [];
    for (const r of reports) {
      const m =
        r.kind === "message"
          ? await db.selectFrom("messages").select(["senderId", "body", "photoKey", "videoKey", "deletedAt"]).where("id", "=", r.messageId).executeTakeFirst()
          : await db.selectFrom("groupMessages").select(["senderId", "body", "photoKey", "videoKey", "deletedAt"]).where("id", "=", r.messageId).executeTakeFirst();
      const sender = m ? await db.selectFrom("users").select("displayName").where("id", "=", m.senderId).executeTakeFirst() : undefined;
      const count = await db
        .selectFrom("chatReports")
        .select(db.fn.countAll<number>().as("n"))
        .where("kind", "=", r.kind)
        .where("messageId", "=", r.messageId)
        .executeTakeFirst();
      rows.push({
        id: r.id,
        kind: r.kind === "group_message" ? "group_message" : "message",
        messageId: r.messageId,
        reason: r.reason,
        createdAt: new Date(r.createdAt).toISOString(),
        reporterName: r.reporterName,
        senderName: sender?.displayName ?? "Unknown",
        body: m?.body ?? "",
        photoUrl: m && !m.deletedAt ? await getChatPhotoUrl(m.photoKey) : null,
        videoUrl: m && !m.deletedAt ? await getChatPhotoUrl(m.videoKey) : null,
        deleted: !m || m.deletedAt !== null,
        reportCount: Number(count?.n ?? 1),
      });
    }
    return { reports: rows } satisfies OutputType;
  });
}
