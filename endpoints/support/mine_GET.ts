import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { ADMIN_PUBLIC_NAME } from "../../helpers/publicName";
import type { OutputType } from "./mine_GET.schema";

// The member's own complaints, with their current status and who is handling them.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const rows = await db
      .selectFrom("supportTickets")
      .leftJoin("users as a", "a.id", "supportTickets.assignedTo")
      .select([
        "supportTickets.id",
        "supportTickets.kind",
        "supportTickets.category",
        "supportTickets.subject",
        "supportTickets.message",
        "supportTickets.status",
        "supportTickets.createdAt",
        "supportTickets.updatedAt",
        "a.displayName as assignedToName",
        "a.role as assignedToRole",
      ])
      .where("supportTickets.userId", "=", actor.id)
      .orderBy("supportTickets.id", "desc")
      .limit(50)
      .execute();
    return {
      items: rows.map(({ assignedToRole, ...r }) => ({
        ...r,
        assignedToName: r.assignedToName && assignedToRole === "admin" && actor.role !== "admin" ? ADMIN_PUBLIC_NAME : r.assignedToName,
        createdAt: new Date(r.createdAt).toISOString(),
        updatedAt: new Date(r.updatedAt).toISOString(),
      })),
    } satisfies OutputType;
  });
}
