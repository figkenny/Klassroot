import { sql } from "kysely";
import { db } from "../../helpers/db";
import { canCreateGroups } from "../../helpers/groups";
import { getAliases, shownName } from "../../helpers/aliases";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { GroupSummary } from "../../helpers/groupTypes";
import type { OutputType } from "./list_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const rows = await sql<{
      id: number;
      name: string;
      role: string;
      memberCount: number;
      lastBody: string | null;
      lastSender: number | null;
      lastAt: Date | null;
      lastDeleted: boolean | null;
    }>`
      select g.id, g.name, me.role,
        (select count(*)::int from chat_group_members x where x.group_id = g.id) as "memberCount",
        coalesce(nullif(lm.body, ''), case when lm.video_key is not null then '🎬 Video' when lm.photo_key is not null then '📷 Photo' else '' end) as "lastBody", lm.sender_id as "lastSender", lm.created_at as "lastAt", (lm.deleted_at is not null) as "lastDeleted"
      from chat_groups g
      join chat_group_members me on me.group_id = g.id and me.user_id = ${actor.id}
      left join lateral (select body, photo_key, video_key, sender_id, created_at, deleted_at from group_messages m where m.group_id = g.id order by m.id desc limit 1) lm on true
      order by coalesce(lm.created_at, g.created_at) desc`.execute(db);

    const senderIds = rows.rows.map((r) => r.lastSender).filter((x): x is number => x !== null);
    const users = senderIds.length ? await db.selectFrom("users").select(["id", "displayName", "role"]).where("id", "in", senderIds).execute() : [];
    const aliases = await getAliases(senderIds);
    const nameOf = new Map(users.map((u) => [u.id, shownName(aliases, u, "user")]));

    const groups: GroupSummary[] = rows.rows.map((r) => ({
      id: r.id,
      name: r.name,
      memberCount: r.memberCount,
      myRole: r.role === "admin" ? "admin" : "member",
      lastMessage: r.lastAt
        ? {
            body: r.lastDeleted ? "This message was deleted" : r.lastBody ?? "",
            senderName: r.lastSender === actor.id ? "You" : nameOf.get(r.lastSender ?? 0) ?? "Member",
            createdAt: new Date(r.lastAt).toISOString(),
          }
        : null,
    }));
    const can = await canCreateGroups(actor);
    return { groups, canCreate: can.allowed, credibilityScore: can.score } satisfies OutputType;
  });
}
