import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./rate_POST.schema";

// After a task is approved, the worker can rate the employer and the employer can rate the worker. Once each.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const sub = await db
      .selectFrom("submissions")
      .innerJoin("tasks", "tasks.id", "submissions.taskId")
      .select(["submissions.id", "submissions.status", "submissions.workerId", "tasks.employerId", "tasks.title"])
      .where("submissions.id", "=", input.submissionId)
      .executeTakeFirst();
    if (!sub) throw new HttpError(404, "Task not found");
    if (sub.status !== "approved") throw new HttpError(400, "You can rate after the work has been approved");

    let revieweeId: number | null;
    if (actor.id === sub.workerId) revieweeId = sub.employerId;
    else if (actor.id === sub.employerId) revieweeId = sub.workerId;
    else throw new HttpError(403, "You can only rate people you worked with");
    if (!revieweeId) throw new HttpError(400, "This task has no employer to rate");

    try {
      await db
        .insertInto("reviews")
        .values({
          submissionId: sub.id,
          reviewerId: actor.id,
          revieweeId,
          rating: input.rating,
          comment: input.comment,
        })
        .execute();
    } catch (e) {
      if (e instanceof Error && e.message.includes("reviews_submission_id_reviewer_id_key")) {
        throw new HttpError(409, "You have already rated this task");
      }
      throw e;
    }

    await notify(revieweeId, {
      type: "review",
      title: "You received a new rating",
      body: `${actor.displayName} rated you ${input.rating} out of 5 for "${sub.title}".`,
      link: `/u/${revieweeId}`,
    });
    return { ok: true } satisfies OutputType;
  });
}