import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { requireStaff } from "../../helpers/supportAgents";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./claim_POST.schema";

// A representative takes an unassigned complaint.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const access = await requireStaff(actor);
    if (!access.isAgent) throw new HttpError(403, "Only customer service representatives can take a complaint.");
    const res = await db
      .updateTable("supportTickets")
      .set({ assignedTo: actor.id, updatedAt: new Date() })
      .where("id", "=", input.ticketId)
      .where("assignedTo", "is", null)
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) === 0) throw new HttpError(409, "Someone else already took this complaint.");
    return { ok: true } satisfies OutputType;
  });
}