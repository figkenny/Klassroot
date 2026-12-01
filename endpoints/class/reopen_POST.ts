import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./reopen_POST.schema";

// Lets a tutor open a class they closed back up for new students (seats permitting).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const res = await db
      .updateTable("classrooms")
      .set({ status: "published" })
      .where("id", "=", input.classId)
      .where("tutorId", "=", actor.id)
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) === 0) throw new HttpError(404, "Class not found");
    return { ok: true } satisfies OutputType;
  });
}