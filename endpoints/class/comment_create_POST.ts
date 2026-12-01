import { publish } from "@floot/realtime";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getClassAccess } from "../../helpers/classroomAccess";
import { HttpError } from "../../helpers/HttpError";
import { channels } from "../../helpers/realtimeChannels";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./comment_create_POST.schema";

// The tutor and every student who joined the class can comment, and all of them can read each other's comments.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const post = await db.selectFrom("classroomPosts").select(["id", "classroomId"]).where("id", "=", input.postId).executeTakeFirst();
    if (!post) throw new HttpError(404, "Post not found");
    const a = await getClassAccess(post.classroomId, actor.id, actor.role);
    if (!a.canComment) throw new HttpError(403, "Join this class to comment.");
    const recent = await db
      .selectFrom("classroomComments")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("authorId", "=", actor.id)
      .where("createdAt", ">", new Date(Date.now() - 60_000))
      .executeTakeFirstOrThrow();
    if (recent.n >= 10) throw new HttpError(429, "You're commenting too quickly. Please wait a minute.");
    const row = await db
      .insertInto("classroomComments")
      .values({ postId: post.id, authorId: actor.id, body: input.body })
      .returning("id")
      .executeTakeFirstOrThrow();

    // instant update for everyone who has the board open
    const pushed = await publish(channels.classroom(post.classroomId), { kind: "board" });
    if (!pushed.ok) console.error("board publish failed", pushed.error);
    return { id: row.id } satisfies OutputType;
  });
}
