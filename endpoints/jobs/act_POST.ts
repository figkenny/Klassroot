import { db } from "../../helpers/db";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { HttpError } from "../../helpers/HttpError";
import { assertJobFileUploaded } from "../../helpers/jobFiles";
import { MAX_REVISIONS, autoReleaseAt, canRefundOverdue, dueFromHours, formatHours, jobFileTypeOf, splitJobPrice } from "../../helpers/jobRules";
import { refundJob, releaseJob } from "../../helpers/jobsEngine";
import { notify } from "../../helpers/notify";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./act_POST.schema";

const LINK = "/dashboard?tab=jobs";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const job = await db.selectFrom("jobs").selectAll().where("id", "=", input.jobId).executeTakeFirst();
    if (!job) throw new HttpError(404, "Job not found");
    const isPoster = job.posterId === actor.id;
    const isWorker = job.workerId === actor.id;

    switch (input.action) {
      case "accept": {
        if (!isPoster || actor.role === "admin") throw new HttpError(403, "Only the person who posted the job can choose a worker.");
        const bid = await db.selectFrom("jobBids").selectAll().where("id", "=", input.bidId).where("jobId", "=", job.id).executeTakeFirst();
        if (!bid) throw new HttpError(404, "That offer was not found.");
        const { feeKobo, workerKobo } = splitJobPrice(job.priceKobo);
        await db.transaction().execute(async (trx) => {
          // lock the poster's row so two jobs can't spend the same balance
          await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
          const j = await trx.selectFrom("jobs").select(["status", "priceKobo"]).where("id", "=", job.id).forUpdate().executeTakeFirstOrThrow();
          if (j.status !== "open") throw new HttpError(409, "This job already has a worker.");
          const balance = await getBalanceKobo(trx, actor.id);
          if (balance < j.priceKobo) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
          await trx
            .insertInto("ledgerEntries")
            .values({ userId: actor.id, kind: "job_escrow", amountKobo: -j.priceKobo, note: `Held for job: ${job.title}`.slice(0, 120) })
            .execute();
          await trx
            .updateTable("jobs")
            .set({ status: "assigned", workerId: bid.workerId, agreedHours: bid.hours, dueAt: dueFromHours(bid.hours), feeKobo, workerKobo, updatedAt: new Date() })
            .where("id", "=", job.id)
            .execute();
        });
        await notify(bid.workerId, { type: "job", title: "You got the job", body: `"${job.title}" is yours. Deliver within ${formatHours(bid.hours)}. The payment is already held safely.`, link: LINK });
        const others = await db.selectFrom("jobBids").select("workerId").where("jobId", "=", job.id).where("workerId", "!=", bid.workerId).execute();
        for (const o of others) await notify(o.workerId, { type: "job", title: "Job taken", body: `"${job.title}" went to another worker.`, link: LINK });
        break;
      }

      case "cancel": {
        if (!(isPoster || actor.role === "admin")) throw new HttpError(403, "You can't cancel this job.");
        const r = await db.updateTable("jobs").set({ status: "cancelled", updatedAt: new Date() }).where("id", "=", job.id).where("status", "=", "open").executeTakeFirst();
        if (Number(r.numUpdatedRows) === 0) throw new HttpError(409, "Only a job with no worker yet can be cancelled. Use the dispute button otherwise.");
        break;
      }

      case "submit": {
        if (!isWorker) throw new HttpError(403, "Only the chosen worker can deliver this job.");
        if (job.status !== "assigned") throw new HttpError(409, "This job isn't waiting for your delivery.");
        const type = jobFileTypeOf(input.fileKey);
        if (!type || !input.fileKey.startsWith(`job-file/${job.id}/${actor.id}/`)) throw new HttpError(400, "That file isn't valid. Please upload it again.");
        const size = await assertJobFileUploaded(input.fileKey, type);
        const now = new Date();
        const r = await db
          .updateTable("jobs")
          .set({ status: "submitted", fileKey: input.fileKey, fileName: input.fileName, fileSize: size, submitNote: input.note ?? null, submittedAt: now, autoReleaseAt: autoReleaseAt(now), updatedAt: now })
          .where("id", "=", job.id)
          .where("status", "=", "assigned")
          .executeTakeFirst();
        if (Number(r.numUpdatedRows) === 0) throw new HttpError(409, "This job isn't waiting for your delivery.");
        await notify(job.posterId, { type: "job", title: "Your job was delivered", body: `"${job.title}" is ready. Approve it to pay and download the file.`, link: LINK });
        break;
      }

      case "approve": {
        if (!isPoster) throw new HttpError(403, "Only the person who posted the job can approve it.");
        const j = await db.transaction().execute((trx) => releaseJob(trx, job.id, ["submitted"]));
        await notify(j.workerId as number, { type: "job", title: "You were paid", body: `"${j.title}" was approved. The money is in your wallet and can be withdrawn.`, link: LINK });
        break;
      }

      case "revision": {
        if (!isPoster) throw new HttpError(403, "Only the person who posted the job can ask for changes.");
        if (job.status !== "submitted") throw new HttpError(409, "There is no delivery to review.");
        if (job.revisions >= MAX_REVISIONS) throw new HttpError(400, `You've used both changes. Approve the work or open a dispute.`);
        await db
          .updateTable("jobs")
          .set({ status: "assigned", revisions: job.revisions + 1, revisionNote: input.note, dueAt: dueFromHours(24), autoReleaseAt: null, updatedAt: new Date() })
          .where("id", "=", job.id)
          .where("status", "=", "submitted")
          .execute();
        await notify(job.workerId as number, { type: "job", title: "Changes requested", body: `"${job.title}": ${input.note}`.slice(0, 200), link: LINK });
        break;
      }

      case "dispute": {
        if (!isPoster && !isWorker) throw new HttpError(403, "You can't dispute this job.");
        const r = await db
          .updateTable("jobs")
          .set({ status: "disputed", disputeBy: actor.id, disputeReason: input.reason, autoReleaseAt: null, updatedAt: new Date() })
          .where("id", "=", job.id)
          .where("status", "in", ["assigned", "submitted"])
          .executeTakeFirst();
        if (Number(r.numUpdatedRows) === 0) throw new HttpError(409, "This job can't be disputed now.");
        await notify(isPoster ? (job.workerId as number) : job.posterId, { type: "job", title: "A dispute was opened", body: `"${job.title}" is with Klassroot for a decision. The money stays held until then.`, link: LINK });
        break;
      }

      case "refund": {
        if (!isPoster) throw new HttpError(403, "Only the person who posted the job can take the money back.");
        if (!canRefundOverdue(job)) throw new HttpError(400, "You can only take the money back when the worker is more than a day late.");
        await db.transaction().execute((trx) => refundJob(trx, job.id, ["assigned"]));
        if (job.workerId) await notify(job.workerId, { type: "job", title: "Job cancelled", body: `"${job.title}" was cancelled because the deadline passed.`, link: LINK });
        break;
      }
    }
    return { ok: true } satisfies OutputType;
  });
}
