import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { holdSponsorFund, resolveSponsorLogo } from "../../helpers/quizSponsor";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./request_POST.schema";

// A member registers as a sponsor and funds a quiz from their wallet. The money is held right away; an admin then
// approves it (the quiz goes live, free for students) or rejects it (the money goes straight back).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role === "admin") throw new HttpError(400, "Admins create sponsored quizzes from the Quiz Arena admin tools.");
    const logoUrl = await resolveSponsorLogo(actor.id, input.logoKey);
    const id = await db.transaction().execute(async (trx) => {
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const open = await trx.selectFrom("quizSponsorships").select("id").where("sponsorId", "=", actor.id).where("status", "=", "pending").limit(5).execute();
      if (open.length >= 3) throw new HttpError(429, "You already have 3 sponsorships waiting for approval. Please wait for a decision.");
      const amountKobo = input.amountNaira * 100;
      await holdSponsorFund(trx, actor.id, amountKobo, input.title);
      const row = await trx
        .insertInto("quizSponsorships")
        .values({ sponsorId: actor.id, sponsorName: input.sponsorName, title: input.title, description: input.description, amountKobo, logoUrl })
        .returning("id")
        .executeTakeFirstOrThrow();
      await logAudit(trx, { actorId: actor.id, action: "sponsor_request", targetType: "sponsorship", targetId: row.id, detail: `${input.amountNaira} naira` });
      return row.id;
    });
    const admins = await db.selectFrom("users").select("id").where("role", "=", "admin").limit(10).execute();
    await Promise.all(admins.map((a) => notify(a.id, { type: "quiz", title: "New sponsored quiz request", body: `${input.sponsorName} wants to sponsor "${input.title}".`, link: "/quiz" })));
    void id;
    return { ok: true, message: "Thank you! Your sponsorship is funded and waiting for admin approval. If it isn't approved, your money is returned to your wallet." } satisfies OutputType;
  });
}
