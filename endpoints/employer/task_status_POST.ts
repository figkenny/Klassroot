import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./task_status_POST.schema";

// Pause, resume or close one of your own tasks. Closing is final and returns the money for unused slots.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "employer", schema }, async (actor, input) => {
    return await db.transaction().execute(async (trx) => {
      const task = await trx
        .selectFrom("tasks")
        .select(["id", "employerId", "status", "priceKobo", "slotsTotal"])
        .where("id", "=", input.taskId)
        .forUpdate()
        .executeTakeFirst();
      if (!task || task.employerId !== actor.id) throw new HttpError(404, "Task not found");
      if (task.status === "closed") throw new HttpError(409, "This task is already closed");
      if (task.status === input.status) return { refundedKobo: 0 } satisfies OutputType;

      let refundedKobo = 0;
      if (input.status === "closed") {
        // slots still unused (pending and approved submissions keep their slot)
        const used = await trx
          .selectFrom("submissions")
          .select((eb) => eb.fn.countAll<string>().as("n"))
          .where("taskId", "=", task.id)
          .where("status", "<>", "rejected")
          .executeTakeFirstOrThrow();
        const unused = Math.max(0, task.slotsTotal - Number(used.n));
        refundedKobo = unused * task.priceKobo;
        if (refundedKobo > 0) {
          await trx
            .insertInto("ledgerEntries")
            .values({
              userId: actor.id,
              kind: "task_funding",
              amountKobo: refundedKobo,
              note: `Refund for unused slots on closed task #${task.id}`,
            })
            .execute();
        }
      }
      await trx.updateTable("tasks").set({ status: input.status }).where("id", "=", task.id).execute();
      return { refundedKobo } satisfies OutputType;
    });
  });
}