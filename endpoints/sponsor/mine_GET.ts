import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./mine_GET.schema";

// The signed-in member's own sponsorships and what happened to each.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const rows = await db
      .selectFrom("quizSponsorships")
      .selectAll()
      .where("sponsorId", "=", actor.id)
      .orderBy("id", "desc")
      .limit(30)
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.id,
        sponsorName: r.sponsorName,
        title: r.title,
        amountKobo: r.amountKobo,
        status: r.status as "pending" | "approved" | "rejected",
        adminNote: r.adminNote,
        competitionId: r.competitionId,
        createdAt: new Date(r.createdAt).toISOString(),
      })),
    } satisfies OutputType;
  });
}
