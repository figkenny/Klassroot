import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./course_decide_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const course = await db.transaction().execute(async (trx) => {
      const c = await trx
        .selectFrom("courses")
        .select(["id", "creatorId", "title", "status"])
        .where("id", "=", input.id)
        .forUpdate()
        .executeTakeFirst();
      if (!c) throw new HttpError(404, "Course not found");
      if (c.status !== "pending") throw new HttpError(409, "This course was already reviewed");
      await trx
        .updateTable("courses")
        .set({
          status: input.approve ? "published" : "rejected",
          adminNote: input.note || null,
          publishedAt: input.approve ? new Date() : null,
        })
        .where("id", "=", c.id)
        .execute();
      await logAudit(trx, {
        actorId: actor.id,
        action: input.approve ? "course.approved" : "course.rejected",
        targetType: "course",
        targetId: c.id,
        detail: `${c.title}${input.note ? `: ${input.note}` : ""}`,
      });
      return c;
    });
    await notify(course.creatorId, {
      type: "course_decision",
      title: input.approve ? "Your course is live" : "Your course needs changes",
      body: input.approve ? `"${course.title}" is now published.` : `"${course.title}" was not approved. ${input.note}`,
      link: "/dashboard",
    });
    return { ok: true } satisfies OutputType;
  });
}