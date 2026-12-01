import { sql } from "kysely";
import { db } from "../../helpers/db";
import { toChatMessages } from "../../helpers/chatMessages";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { getAliases, shownAvatar, shownName } from "../../helpers/aliases";
import { schema, type OutputType } from "./messages_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (input.withUserId === actor.id) throw new HttpError(400, "You can't message yourself");

    const person = await db
      .selectFrom("users")
      .select(["id", "displayName", "role", "accountType", "avatarUrl"])
      .where("id", "=", input.withUserId)
      .executeTakeFirst();
    if (!person) throw new HttpError(404, "That person was not found");

    const rows = await db
      .selectFrom("messages")
      .select(["id", "senderId", "recipientId", "body", "photoKey", "videoKey", "createdAt", "editedAt", "deletedAt"])
      .where(
        sql<boolean>`((sender_id = ${actor.id} and recipient_id = ${person.id}) or (sender_id = ${person.id} and recipient_id = ${actor.id}))`
      )
      .orderBy("id", "desc")
      .limit(200)
      .execute();

    const ordered = rows.reverse();
    const chatMessages = await toChatMessages(ordered);

    const aliases = await getAliases([person.id]);
    const seen = await db.selectFrom("sessions").select(sql<Date | null>`max(last_accessed)`.as("seen")).where("userId", "=", person.id).executeTakeFirst();
    return {
      person: { ...person, lastSeenAt: seen?.seen ? new Date(seen.seen).toISOString() : null, displayName: shownName(aliases, person, actor.role), avatarUrl: shownAvatar(aliases, person, actor.role) },
      messages: chatMessages,
    } satisfies OutputType;
  });
}