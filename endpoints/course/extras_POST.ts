import { db } from "../../helpers/db";
import { saveCourseExtras } from "../../helpers/courseExtras";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./extras_POST.schema";

// Only the course's own tutor (or an admin) can change these. Learners' results and review schedules are kept.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await db.transaction().execute((trx) => saveCourseExtras(trx, actor, input));
    return { ok: true } satisfies OutputType;
  });
}