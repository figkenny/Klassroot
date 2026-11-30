import type { Transaction } from "kysely";
import { db } from "./db";
import { HttpError } from "./HttpError";
import { notify } from "./notify";
import type { DB } from "./schema";

// Backend only. The only places where job money moves. Both run inside the caller's transaction and lock the job row first,
// so a job can be paid out or refunded exactly once, whatever happens at the same time.

type Trx = Transaction<DB>;

// Escrow goes to the worker (minus Klassroot's fee). Allowed from "submitted" or "disputed".
export async function releaseJob(trx: Trx, jobId: number, allowed: string[]) {
  const j = await trx.selectFrom("jobs").selectAll().where("id", "=", jobId).forUpdate().executeTakeFirst();
  if (!j) throw new HttpError(404, "Job not found");
  if (!allowed.includes(j.status) || !j.workerId) throw new HttpError(409, "This job can't be paid out right now.");
  await trx
    .insertInto("ledgerEntries")
    .values({ userId: j.workerId, kind: "job_earning", amountKobo: j.workerKobo, note: `Job: ${j.title}`.slice(0, 120) })
    .execute();
  await trx.updateTable("jobs").set({ status: "paid", paidAt: new Date(), autoReleaseAt: null, updatedAt: new Date() }).where("id", "=", j.id).execute();
  return j;
}

// Escrow goes back to the poster in full. Allowed from "assigned", "submitted" or "disputed".
export async function refundJob(trx: Trx, jobId: number, allowed: string[]) {
  const j = await trx.selectFrom("jobs").selectAll().where("id", "=", jobId).forUpdate().executeTakeFirst();
  if (!j) throw new HttpError(404, "Job not found");
  if (!allowed.includes(j.status)) throw new HttpError(409, "This job can't be refunded right now.");
  await trx
    .insertInto("ledgerEntries")
    .values({ userId: j.posterId, kind: "job_refund", amountKobo: j.priceKobo, note: `Job refunded: ${j.title}`.slice(0, 120) })
    .execute();
  await trx.updateTable("jobs").set({ status: "refunded", autoReleaseAt: null, updatedAt: new Date() }).where("id", "=", j.id).execute();
  return j;
}

// Pays workers whose poster stayed silent for 3 days after delivery. Called whenever jobs are listed (there is no timer).
export async function settleDueJobs(): Promise<void> {
  const due = await db
    .selectFrom("jobs")
    .select("id")
    .where("status", "=", "submitted")
    .where("autoReleaseAt", "<", new Date())
    .limit(20)
    .execute();
  for (const d of due) {
    try {
      const j = await db.transaction().execute((trx) => releaseJob(trx, d.id, ["submitted"]));
      await notify(j.workerId as number, { type: "job", title: "You were paid", body: `"${j.title}" was released to you automatically.`, link: "/dashboard?tab=jobs" });
      await notify(j.posterId, { type: "job", title: "Job paid automatically", body: `You didn't respond for 3 days, so "${j.title}" was paid out and the file is yours to download.`, link: "/dashboard?tab=jobs" });
    } catch (e) {
      console.error("auto release skipped", d.id, e);
    }
  }
}
