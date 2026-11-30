import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./remove_POST.schema";

// A course nobody bought is deleted. If students already paid, it is archived instead: hidden from the shop
// but those students keep their lessons, exam and certificate.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const isAdmin = actor.role === "admin";
    return await db.transaction().execute(async (trx) => {
      const c = await trx
        .selectFrom("courses")
        .select(["id", "creatorId", "title"])
        .where("id", "=", input.courseId)
        .forUpdate()
        .executeTakeFirst();
      if (!c || (!isAdmin && c.creatorId !== actor.id)) throw new HttpError(404, "Course not found");
      const sold = await trx
        .selectFrom("courseEnrollments")
        .select((eb) => eb.fn.countAll<string>().as("n"))
        .where("courseId", "=", c.id)
        .executeTakeFirstOrThrow();
      let result: "deleted" | "archived";
      if (Number(sold.n) === 0) {
        await trx.deleteFrom("courses").where("id", "=", c.id).execute();
        result = "deleted";
      } else {
        await trx.updateTable("courses").set({ status: "archived" }).where("id", "=", c.id).execute();
        result = "archived";
      }
      if (isAdmin) {
        await logAudit(trx, { actorId: actor.id, action: `course.${result}`, targetType: "course", targetId: c.id, detail: c.title });
      }
      return { result } satisfies OutputType;
    });
  });
}