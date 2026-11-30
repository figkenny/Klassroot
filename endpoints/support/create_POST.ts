import { sql } from "kysely";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { pickAgent } from "../../helpers/supportAgents";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./create_POST.schema";

// A member sends a complaint or dispute. It is assigned to the customer service representative with the lightest
// workload. If the support team is empty it waits for an admin.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const open = await db
      .selectFrom("supportTickets")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("userId", "=", actor.id)
      .where("status", "<>", "resolved")
      .executeTakeFirstOrThrow();
    if (open.n >= 5) throw new HttpError(429, "You already have several open requests. Please wait for a reply.");

    if (input.submissionId) {
      const sub = await db
        .selectFrom("submissions")
        .innerJoin("tasks", "tasks.id", "submissions.taskId")
        .select(["submissions.workerId", "tasks.employerId"])
        .where("submissions.id", "=", input.submissionId)
        .executeTakeFirst();
      if (!sub || (sub.workerId !== actor.id && sub.employerId !== actor.id)) {
        throw new HttpError(403, "You can only report problems with your own activity");
      }
    }

    const agentId = await pickAgent();
    const ticket = await db
      .insertInto("supportTickets")
      .values({
        userId: actor.id,
        kind: input.kind,
        category: input.category,
        subject: input.subject,
        message: input.message,
        submissionId: input.submissionId ?? null,
        assignedTo: agentId,
      })
      .returning("id")
      .executeTakeFirstOrThrow();

    const what = input.kind === "dispute" ? "dispute" : "complaint";
    if (agentId) {
      await notify(agentId, {
        type: "support",
        title: `New ${what} assigned to you`,
        body: `${actor.displayName}: ${input.subject}`,
        link: "/support-desk",
      });
    } else {
      // nobody on the support team yet: tell the admins
      const admins = await db.selectFrom("users").select("id").where("role", "=", "admin").execute();
      for (const a of admins) {
        await notify(a.id, { type: "support", title: `New ${what}`, body: `${actor.displayName}: ${input.subject}`, link: "/admin" });
      }
    }
    await notify(actor.id, {
      type: "support",
      title: `We received your ${what}`,
      body: `Reference #${ticket.id}. You can follow its status on the Support page.`,
      link: "/support",
    });
    return { id: ticket.id } satisfies OutputType;
  });
}