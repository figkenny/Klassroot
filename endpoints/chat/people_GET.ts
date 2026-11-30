import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { ADMIN_PUBLIC_NAME } from "../../helpers/publicName";
import { getAliases, shownAvatar, shownName } from "../../helpers/aliases";
import { schema, type ChatPerson, type OutputType } from "./people_GET.schema";

const MAX_PEOPLE = 50;

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const q = input.q ?? "";

    // Unread counts per sender, across everyone
    const unreadRows = await db
      .selectFrom("messages")
      .select(["senderId", sql<number>`count(*)::int`.as("n")])
      .where("recipientId", "=", actor.id)
      .where("readAt", "is", null)
      .groupBy("senderId")
      .execute();
    const unreadBy = new Map(unreadRows.map((r) => [r.senderId, r.n]));
    const totalUnread = unreadRows.reduce((sum, r) => sum + r.n, 0);

    // Most recent messages, newest first -> last message per conversation partner
    const recent = await db
      .selectFrom("messages")
      .select(["senderId", "recipientId", "body", "photoKey", "videoKey", "createdAt", "deletedAt"])
      .where(sql<boolean>`(sender_id = ${actor.id} or recipient_id = ${actor.id})`)
      .orderBy("id", "desc")
      .limit(400)
      .execute();
    const lastBy = new Map<number, NonNullable<ChatPerson["lastMessage"]>>();
    const partnerOrder: number[] = [];
    for (const m of recent) {
      const partner = m.senderId === actor.id ? m.recipientId : m.senderId;
      if (!lastBy.has(partner)) {
        lastBy.set(partner, {
          body: m.deletedAt ? "This message was deleted" : m.body || (m.videoKey ? "🎬 Video" : m.photoKey ? "📷 Photo" : ""),
          createdAt: new Date(m.createdAt).toISOString(),
          fromMe: m.senderId === actor.id,
        });
        partnerOrder.push(partner);
      }
    }

    const cols = ["id", "displayName", "role", "accountType", "avatarUrl"] as const;
    let users;
    if (q) {
      users = await db
        .selectFrom("users")
        .select([...cols])
        .where("id", "<>", actor.id)
        // an admin is found by the public label, never by their real name
        .where(
          actor.role === "admin"
            ? sql<boolean>`display_name ilike ${`%${q}%`}`
            : // a member with a private identity is found by the alias, never by the real name
              sql<boolean>`((role <> 'admin' and not exists (select 1 from staff_aliases a where a.user_id = users.id) and display_name ilike ${`%${q}%`})
                or exists (select 1 from staff_aliases a where a.user_id = users.id and a.alias ilike ${`%${q}%`})
                or (role = 'admin' and ${ADMIN_PUBLIC_NAME} ilike ${`%${q}%`}))`
        )
        .orderBy("displayName")
        .limit(30)
        .execute();
    } else {
      const partnerIds = partnerOrder.slice(0, MAX_PEOPLE);
      const partners = partnerIds.length
        ? await db.selectFrom("users").select([...cols]).where("id", "in", partnerIds).execute()
        : [];
      let othersQuery = db
        .selectFrom("users")
        .select([...cols])
        .where("id", "<>", actor.id);
      if (partnerIds.length) othersQuery = othersQuery.where("id", "not in", partnerIds);
      const others = await othersQuery
        .orderBy("displayName")
        .limit(Math.max(MAX_PEOPLE - partners.length, 0))
        .execute();
      users = [...partners, ...others];
    }

    const seenRows = users.length
      ? await db
          .selectFrom("sessions")
          .select(["userId", sql<Date | null>`max(last_accessed)`.as("seen")])
          .where("userId", "in", users.map((u) => u.id))
          .groupBy("userId")
          .execute()
      : [];
    const seenBy = new Map(seenRows.map((r) => [r.userId, r.seen ? new Date(r.seen).toISOString() : null]));

    const aliases = await getAliases(users.map((u) => u.id));
    const people: ChatPerson[] = users.map((u) => ({
      id: u.id,
      displayName: shownName(aliases, u, actor.role),
      role: u.role,
      accountType: u.accountType,
      avatarUrl: shownAvatar(aliases, u, actor.role),
      lastMessage: lastBy.get(u.id) ?? null,
      unread: unreadBy.get(u.id) ?? 0,
      lastSeenAt: seenBy.get(u.id) ?? null,
    }));
    // People you've talked to first (newest conversation on top), then everyone else by name
    people.sort((a, b) => {
      if (a.lastMessage && b.lastMessage) return b.lastMessage.createdAt.localeCompare(a.lastMessage.createdAt);
      if (a.lastMessage) return -1;
      if (b.lastMessage) return 1;
      return a.displayName.localeCompare(b.displayName);
    });

    const count = await db
      .selectFrom("users")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("id", "<>", actor.id)
      .executeTakeFirst();

    return { people, totalUnread, totalMembers: count?.n ?? people.length } satisfies OutputType;
  });
}