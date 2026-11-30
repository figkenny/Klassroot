import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./close_POST.schema";

// Stops new enrollments. Students who already paid keep their access.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const res = await db
      .updateTable("classrooms")
      .set({ status: "closed" })
      .where("id", "=", input.classId)
      .where("tutorId", "=", actor.id)
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) === 0) throw new HttpError(404, "Class not found");
    return { ok: true } satisfies OutputType;
  });
}