import { db } from "../../helpers/db";
import { getClassAccess } from "../../helpers/classroomAccess";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { publicName } from "../../helpers/publicName";
import { schema, type BoardAuthor, type OutputType } from "./posts_GET.schema";

// The discussion board of one classroom: the tutor's posts and every student's comments.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const a = await getClassAccess(input.classId, actor.id, actor.role);
    if (!a.canView) throw new HttpError(403, "Join this class to see its discussion.");

    const full = await db
      .selectFrom("classrooms")
      .select(["startsAt", "durationMinutes", "joinLink"])
      .where("id", "=", a.cls.id)
      .executeTakeFirstOrThrow();

    const posts = await db
      .selectFrom("classroomPosts")
      .select(["id", "authorId", "body", "createdAt"])
      .where("classroomId", "=", a.cls.id)
      .orderBy("id", "desc")
      .limit(30)
      .execute();
    const postIds = posts.map((p) => p.id);
    const comments = postIds.length
      ? await db
          .selectFrom("classroomComments")
          .select(["id", "postId", "authorId", "body", "createdAt"])
          .where("postId", "in", postIds)
          .orderBy("id")
          .limit(1000)
          .execute()
      : [];

    const userIds = Array.from(new Set([a.cls.tutorId, ...posts.map((p) => p.authorId), ...comments.map((c) => c.authorId)]));
    const users = await db.selectFrom("users").select(["id", "displayName", "avatarUrl", "role"]).where("id", "in", userIds).execute();
    // the admin is only ever "Klassroot" to members: no real name, no photo
    const author = (id: number): BoardAuthor => {
      const u = users.find((x) => x.id === id);
      const hide = !!u && u.role === "admin" && actor.role !== "admin";
      return {
        id,
        name: u ? publicName(u, actor.role) : "Member",
        avatarUrl: hide ? null : u?.avatarUrl ?? null,
        isTutor: id === a.cls.tutorId,
        isKlassroot: !!u && u.role === "admin",
      };
    };
    const mod = a.isTutor || a.isAdmin;
    const enrolled = await db
      .selectFrom("classroomEnrollments")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("classroomId", "=", a.cls.id)
      .executeTakeFirst();

    return {
      classTitle: a.cls.title,
      tutorName: author(a.cls.tutorId).name,
      byKlassroot: author(a.cls.tutorId).isKlassroot,
      startsAt: new Date(full.startsAt).toISOString(),
      durationMinutes: full.durationMinutes,
      joinLink: full.joinLink,
      canPost: a.isTutor,
      canComment: a.canComment,
      enrolledCount: Number(enrolled?.n ?? 0),
      posts: posts.map((p) => ({
        id: p.id,
        body: p.body,
        createdAt: new Date(p.createdAt).toISOString(),
        author: author(p.authorId),
        canDelete: mod,
        comments: comments
          .filter((c) => c.postId === p.id)
          .map((c) => ({
            id: c.id,
            body: c.body,
            createdAt: new Date(c.createdAt).toISOString(),
            author: author(c.authorId),
            canDelete: mod || c.authorId === actor.id,
          })),
      })),
    } satisfies OutputType;
  });
}