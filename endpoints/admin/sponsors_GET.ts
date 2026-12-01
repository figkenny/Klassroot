import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./sponsors_GET.schema";

// Sponsorship requests, waiting ones first.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const rows = await db
      .selectFrom("quizSponsorships as s")
      .innerJoin("users as u", "u.id", "s.sponsorId")
      .select(["s.id", "s.sponsorName", "s.title", "s.description", "s.amountKobo", "s.status", "s.adminNote", "s.competitionId", "s.createdAt", "s.logoUrl", "u.displayName as memberName", "u.email as memberEmail"])
      .orderBy("s.id", "desc")
      .limit(100)
      .execute();
    const items = rows
      .map((r) => ({
        id: r.id,
        sponsorName: r.sponsorName,
        memberName: r.memberName,
        memberEmail: r.memberEmail,
        title: r.title,
        description: r.description,
        amountKobo: r.amountKobo,
        status: r.status as "pending" | "approved" | "rejected",
        adminNote: r.adminNote,
        competitionId: r.competitionId,
        logoUrl: r.logoUrl,
        createdAt: new Date(r.createdAt).toISOString(),
      }))
      .sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));
    return { items } satisfies OutputType;
  });
}
