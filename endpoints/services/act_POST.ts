import { db } from "../../helpers/db";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { HttpError } from "../../helpers/HttpError";
import { dueFromHours, formatHours } from "../../helpers/jobRules";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { MAX_ACTIVE_SERVICES, splitServicePrice } from "../../helpers/serviceRules";
import { schema, type OutputType } from "./act_POST.schema";

// Hiring a service holds the price in Klassroot escrow and creates an ordinary job order,
// so delivery, approval, changes, disputes, refunds and auto-release all use the proven jobs flow.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member", schema }, async (actor, input) => {
    const s = await db.selectFrom("services").selectAll().where("id", "=", input.serviceId).executeTakeFirst();
    if (!s) throw new HttpError(404, "Service not found");

    if (input.action === "pause" || input.action === "resume") {
      if (s.providerId !== actor.id) throw new HttpError(403, "This isn't your service.");
      if (input.action === "resume") {
        const n = await db
          .selectFrom("services")
          .select((eb) => eb.fn.countAll<string>().as("n"))
          .where("providerId", "=", actor.id)
          .where("active", "=", true)
          .executeTakeFirstOrThrow();
        if (Number(n.n) >= MAX_ACTIVE_SERVICES) throw new HttpError(429, `You can have up to ${MAX_ACTIVE_SERVICES} active services.`);
      }
      await db.updateTable("services").set({ active: input.action === "resume" }).where("id", "=", s.id).execute();
      return { ok: true } satisfies OutputType;
    }

    // hire
    if (s.providerId === actor.id) throw new HttpError(400, "You can't hire your own service.");
    if (!s.active) throw new HttpError(409, "This service is paused right now.");
    const { feeKobo, workerKobo } = splitServicePrice(s.priceKobo);
    const jobId = await db.transaction().execute(async (trx) => {
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const balance = await getBalanceKobo(trx, actor.id);
      if (balance < s.priceKobo) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
      const job = await trx
        .insertInto("jobs")
        .values({
          posterId: actor.id,
          workerId: s.providerId,
          serviceId: s.id,
          title: s.title,
          description: s.description,
          category: s.category,
          priceKobo: s.priceKobo,
          status: "assigned",
          agreedHours: s.deliveryHours,
          dueAt: dueFromHours(s.deliveryHours),
          feeKobo,
          workerKobo,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      await trx
        .insertInto("ledgerEntries")
        .values({ userId: actor.id, kind: "job_escrow", amountKobo: -s.priceKobo, note: `Held for service: ${s.title}`.slice(0, 120) })
        .execute();
      return job.id;
    });
    await notify(s.providerId, {
      type: "job",
      title: "Someone hired your service",
      body: `"${s.title}" was hired. Deliver within ${formatHours(s.deliveryHours)}. The payment is already held safely by Klassroot.`,
      link: "/dashboard?tab=jobs",
    });
    return { ok: true, jobId } satisfies OutputType;
  });
}
