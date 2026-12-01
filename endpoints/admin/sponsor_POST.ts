import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { createSponsoredCompetition, holdSponsorFund, refundSponsorFund, resolveSponsorLogo } from "../../helpers/quizSponsor";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./sponsor_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const ok = (message: string) => ({ ok: true, message }) satisfies OutputType;
    const notices: { userId: number; title: string; body: string }[] = [];

    const message = await db.transaction().execute(async (trx) => {
      if (input.action === "create") {
        const sponsor = await trx
          .selectFrom("users")
          .select(["id", "role"])
          .where((eb) => eb.fn("lower", [eb.ref("email")]), "=", input.sponsorEmail.toLowerCase())
          .executeTakeFirst();
        if (!sponsor) throw new HttpError(404, "No member has that email address.");
        if (sponsor.role === "admin") throw new HttpError(400, "A sponsor must be a regular member, not an admin.");
        const amountKobo = input.amountNaira * 100;
        const logoUrl = await resolveSponsorLogo(actor.id, input.logoKey);
        await holdSponsorFund(trx, sponsor.id, amountKobo, input.title);
        const competitionId = await createSponsoredCompetition(trx, { sponsorId: sponsor.id, sponsorName: input.sponsorName, title: input.title, description: input.description, amountKobo, createdBy: actor.id, logoUrl });
        const row = await trx
          .insertInto("quizSponsorships")
          .values({ sponsorId: sponsor.id, sponsorName: input.sponsorName, title: input.title, description: input.description, amountKobo, logoUrl, status: "approved", competitionId, decidedAt: new Date() })
          .returning("id")
          .executeTakeFirstOrThrow();
        await logAudit(trx, { actorId: actor.id, action: "sponsor_create", targetType: "quiz", targetId: competitionId, detail: `sponsorship ${row.id}, ${input.amountNaira} naira` });
        notices.push({ userId: sponsor.id, title: "Your sponsored quiz is live", body: `${input.title} is now open to students, free of charge.` });
        return `Sponsored quiz created. ${input.sponsorName} is shown under the topic, entry is free, and 75% of the fund goes to the winners. Now add its questions and run it like any other competition.`;
      }

      const s = await trx.selectFrom("quizSponsorships").selectAll().where("id", "=", input.sponsorshipId).forUpdate().executeTakeFirst();
      if (!s) throw new HttpError(404, "Sponsorship not found.");
      if (s.status !== "pending") throw new HttpError(400, "This request has already been decided.");

      if (input.action === "reject") {
        await refundSponsorFund(trx, s.sponsorId, s.amountKobo, s.title);
        await trx.updateTable("quizSponsorships").set({ status: "rejected", adminNote: input.note || null, decidedAt: new Date() }).where("id", "=", s.id).execute();
        await logAudit(trx, { actorId: actor.id, action: "sponsor_reject", targetType: "sponsorship", targetId: s.id });
        notices.push({ userId: s.sponsorId, title: "Sponsorship not approved", body: `"${s.title}" was not approved and your money was returned to your wallet.${input.note ? ` Note: ${input.note}` : ""}` });
        return "Request rejected and the sponsor's money was returned.";
      }

      const sponsorName = input.sponsorName ?? s.sponsorName;
      const title = input.title ?? s.title;
      const competitionId = await createSponsoredCompetition(trx, { sponsorId: s.sponsorId, sponsorName, title, description: s.description, amountKobo: s.amountKobo, createdBy: actor.id, logoUrl: s.logoUrl });
      await trx.updateTable("quizSponsorships").set({ status: "approved", competitionId, sponsorName, title, decidedAt: new Date() }).where("id", "=", s.id).execute();
      await logAudit(trx, { actorId: actor.id, action: "sponsor_approve", targetType: "quiz", targetId: competitionId, detail: `sponsorship ${s.id}` });
      notices.push({ userId: s.sponsorId, title: "Your sponsored quiz is live", body: `${title} is now open to students, free of charge.` });
      return "Approved. The sponsored quiz is live. Add its questions and run it like any other competition.";
    });

    await Promise.all(notices.map((n) => notify(n.userId, { type: "quiz", title: n.title, body: n.body, link: "/quiz" })));
    return ok(message);
  });
}
