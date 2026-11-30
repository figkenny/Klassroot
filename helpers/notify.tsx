import { publish } from "@floot/realtime";
import { db } from "./db";
import { channels } from "./realtimeChannels";

export type NotificationInput = {
  type: string;
  title: string;
  body?: string;
  link?: string;
};

// Backend only. Saves a notification and pushes it live to the person's private channel.
// Never throws: a failed notification must not break the action that caused it.
export async function notify(userId: number, n: NotificationInput): Promise<void> {
  try {
    const row = await db
      .insertInto("notifications")
      .values({ userId, type: n.type, title: n.title, body: n.body ?? "", link: n.link ?? null })
      .returning(["id", "createdAt"])
      .executeTakeFirstOrThrow();
    const result = await publish(channels.user(String(userId)), {
      kind: "notification",
      notification: {
        id: row.id,
        type: n.type,
        title: n.title,
        body: n.body ?? "",
        link: n.link ?? null,
        createdAt: new Date(row.createdAt).toISOString(),
      },
    });
    if (!result.ok) console.error("notification push failed", result.error);
  } catch (e) {
    console.error("notify failed", e);
  }
}