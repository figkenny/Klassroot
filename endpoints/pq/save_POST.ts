import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { withinTime } from "../../helpers/pastQuestions";
import { cleanAnswers } from "../../helpers/pqAttempt";
import { requirePqSubscription } from "../../helpers/pqAccess";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./save_POST.schema";

// Keeps the answers so far, so a dropped connection or a closed tab doesn't lose them.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requirePqSubscription(db, actor);
    const a = await db.selectFrom("pqAttempts").select(["id", "total", "startedAt", "limitSeconds", "submittedAt"]).where("id", "=", input.id).where("userId", "=", actor.id).executeTakeFirst();
    if (!a) throw new HttpError(404, "Attempt not found");
    if (a.submittedAt) throw new HttpError(409, "This attempt was already submitted.");
    if (!withinTime(a.startedAt, a.limitSeconds)) throw new HttpError(409, "Time is up for this attempt.");
    await db.updateTable("pqAttempts").set({ answers: JSON.stringify(cleanAnswers(input.answers, a.total)) }).where("id", "=", a.id).execute();
    return { ok: true } satisfies OutputType;
  });
}
