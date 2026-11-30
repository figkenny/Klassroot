import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { GROUP_MAX_MEMBERS } from "../../helpers/groupTypes";
import { schema, type OutputType } from "./join_preview_GET.schema";

// Public card for a group link: only the group's name and how many people are in it.
const reply = (data: unknown, status = 200) => new Response(superjson.stringify(data), { status });

export async function handle(request: Request) {
  try {
    const input = schema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const g = await db
      .selectFrom("chatGroups")
      .select(["id", "name", sql<number>`(select count(*)::int from chat_group_members m where m.group_id = chat_groups.id)`.as("memberCount")])
      .where("inviteCode", "=", input.code)
      .executeTakeFirst();
    if (!g) return reply({ error: "This group link is no longer valid." }, 404);
    return reply({ name: g.name, memberCount: g.memberCount, full: g.memberCount >= GROUP_MAX_MEMBERS } satisfies OutputType);
  } catch {
    return reply({ error: "This group link isn't valid." }, 400);
  }
}
