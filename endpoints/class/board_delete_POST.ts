import { publish } from "@floot/realtime";
import { db } from "../../helpers/db";
import { getClassAccess } from "../../helpers/classroomAccess";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { channels } from "../../helpers/realtimeChannels";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./board_delete_POST.schema";

// Tutors and admins can delete any post or comment in the class; students can delete their own comments.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    let classId: number;
    if (input.postId) {
      const post = await db.selectFrom("classroomPosts").select(["id", "classroomId"]).where("id", "=", input.postId).executeTakeFirst();
      if (!post) throw new HttpError(404, "Post not found");
      const a = await getClassAccess(post.classroomId, actor.id, actor.role);
      if (!(a.isTutor || a.isAdmin)) throw new HttpError(403, "Only the tutor can delete posts.");
      await db.deleteFrom("classroomPosts").where("id", "=", post.id).execute();
      if (a.isAdmin && !a.isTutor) {
        await logAudit(db, { actorId: actor.id, action: "classroom.post_deleted", targetType: "classroom", targetId: post.classroomId });
      }
      classId = post.classroomId;
    } else if (input.commentId) {
      const c = await db
        .selectFrom("classroomComments")
        .innerJoin("classroomPosts", "classroomPosts.id", "classroomComments.postId")
        .select(["classroomComments.id", "classroomComments.authorId", "classroomPosts.classroomId"])
        .where("classroomComments.id", "=", input.commentId)
        .executeTakeFirst();
      if (!c) throw new HttpError(404, "Comment not found");
      const a = await getClassAccess(c.classroomId, actor.id, actor.role);
      if (!(a.isTutor || a.isAdmin || c.authorId === actor.id)) throw new HttpError(403, "You can only delete your own comments.");
      await db.deleteFrom("classroomComments").where("id", "=", c.id).execute();
      if (a.isAdmin && !a.isTutor && c.authorId !== actor.id) {
        await logAudit(db, { actorId: actor.id, action: "classroom.comment_deleted", targetType: "classroom", targetId: c.classroomId });
      }
      classId = c.classroomId;
    } else {
      throw new HttpError(400, "Choose a post or a comment");
    }

    // instant update for everyone who has the board open
    const pushed = await publish(channels.classroom(classId), { kind: "board" });
    if (!pushed.ok) console.error("board publish failed", pushed.error);
    return { ok: true } satisfies OutputType;
  });
}
