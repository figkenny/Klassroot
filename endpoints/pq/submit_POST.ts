import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { withinTime } from "../../helpers/pastQuestions";
import { cleanAnswers, finalizeAttempt } from "../../helpers/pqAttempt";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./submit_POST.schema";

// Marks the attempt. The server does the marking. If the time ran out long ago, only the answers saved earlier count.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await db.transaction().execute(async (trx) => {
      const a = await trx.selectFrom("pqAttempts").selectAll().where("id", "=", input.id).where("userId", "=", actor.id).forUpdate().executeTakeFirst();
      if (!a) throw new HttpError(404, "Attempt not found");
      if (a.submittedAt) return; // already marked: nothing more to do
      const answers = withinTime(a.startedAt, a.limitSeconds) ? cleanAnswers(input.answers, a.total) : cleanAnswers(a.answers, a.total);
      await finalizeAttempt(trx, a, answers);
    });
    return { ok: true } satisfies OutputType;
  });
}
