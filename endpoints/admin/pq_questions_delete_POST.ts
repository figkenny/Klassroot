import { db } from "../../helpers/db";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./pq_questions_delete_POST.schema";

// Removes questions from the bank. Attempts already taken keep their score, but a deleted question no longer shows in their review.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const r = await db.deleteFrom("pqQuestions").where("id", "in", input.ids).executeTakeFirst();
    await logAudit(db, { actorId: actor.id, action: "pq_questions_deleted", targetType: "pq_bank", targetId: String(input.ids.length), detail: input.ids.slice(0, 20).join(",") });
    return { deleted: Number(r.numDeletedRows) } satisfies OutputType;
  });
}
