import { sql } from "kysely";
import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./list_GET.schema";

const PAGE = 20;

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    let q = db
      .selectFrom("notifications")
      .select(["id", "type", "title", "body", "link", "readAt", "createdAt"])
      .where("userId", "=", actor.id)
      .orderBy("id", "desc")
      .limit(PAGE + 1);
    if (input.before) q = q.where("id", "<", input.before);
    const rows = await q.execute();

    const unread = await db
      .selectFrom("notifications")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("userId", "=", actor.id)
      .where("readAt", "is", null)
      .executeTakeFirstOrThrow();

    return {
      items: rows.slice(0, PAGE).map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        link: n.link,
        read: n.readAt !== null,
        createdAt: new Date(n.createdAt).toISOString(),
      })),
      unread: unread.n,
      hasMore: rows.length > PAGE,
    } satisfies OutputType;
  });
}