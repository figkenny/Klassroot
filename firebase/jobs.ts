// The jobs board: post a job, bid, pick a worker (money is held), deliver, approve / change / dispute / refund.
import { HttpError } from "../helpers/HttpError";
import { MAX_JOBS_PER_DAY, MAX_JOB_FILE_BYTES, MAX_REVISIONS, JOB_FILE_TYPES, autoReleaseAt, canRefundOverdue, dueFromHours, formatHours, jobFileBytesMatch, jobFileTypeOf, splitJobPrice, type JobFileType } from "../helpers/jobRules";
import { publicName } from "../helpers/publicName";
import { getUsers } from "./aliases";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import type { Tx } from "./firestore";
import { InsufficientFundsError, applyLedger } from "./money";
import { notificationWrite, notify } from "./notify";
import { getInfo, readBytes, signedPrivateUrl, uploadSlot } from "./storage";

export type JobDoc = {
  id: number; posterId: number; title: string; description: string; category: string; priceKobo: number; neededBy: Date | null; status: string; workerId: number | null;
  agreedHours: number | null; dueAt: Date | null; feeKobo: number; workerKobo: number; fileKey: string | null; fileName: string | null; fileSize: number | null;
  submitNote: string | null; submittedAt: Date | null; autoReleaseAt: Date | null; revisions: number; revisionNote: string | null;
  disputeBy: number | null; disputeReason: string | null; resolution: string | null; paidAt: Date | null; createdAt: Date; updatedAt: Date; serviceId?: number | null;
};
type BidDoc = { id: number; jobId: number; workerId: number; hours: number; message: string; createdAt: Date };
const jobPath = (id: number) => `${C.jobs}/${id}`;
const LINK = "/dashboard?tab=jobs";
const iso = (d: Date | null) => (d ? d.toISOString() : null);

// ---- the only two places where job money moves (inside the caller's transaction) ----
// Escrow goes to the worker (minus Klassroot's fee). Allowed from "submitted" or "disputed".
export async function releaseJob(tx: Tx, jobId: number, allowed: string[]): Promise<JobDoc> {
  const d = await tx.get<JobDoc>(jobPath(jobId));
  if (!d) throw new HttpError(404, "Job not found");
  const j = d.data;
  if (!allowed.includes(j.status) || !j.workerId) throw new HttpError(409, "This job can't be paid out right now.");
  await applyLedger(tx, [{ userId: j.workerId, kind: "job_earning", amountKobo: j.workerKobo, note: `Job: ${j.title}`.slice(0, 120) }]);
  tx.write({ type: "update", path: d.path, data: { status: "paid", paidAt: new Date(), autoReleaseAt: null, updatedAt: new Date() } });
  return j;
}
// Escrow goes back to the poster in full. Allowed from "assigned", "submitted" or "disputed".
export async function refundJob(tx: Tx, jobId: number, allowed: string[]): Promise<JobDoc> {
  const d = await tx.get<JobDoc>(jobPath(jobId));
  if (!d) throw new HttpError(404, "Job not found");
  const j = d.data;
  if (!allowed.includes(j.status)) throw new HttpError(409, "This job can't be refunded right now.");
  await applyLedger(tx, [{ userId: j.posterId, kind: "job_refund", amountKobo: j.priceKobo, note: `Job refunded: ${j.title}`.slice(0, 120) }]);
  tx.write({ type: "update", path: d.path, data: { status: "refunded", autoReleaseAt: null, updatedAt: new Date() } });
  return j;
}

// Pays workers whose poster stayed silent for 3 days after delivery. Called whenever jobs are listed (and by the scheduled job once it exists).
export async function settleDueJobs(ctx: Ctx): Promise<void> {
  const due = await ctx.fs.query<JobDoc>(C.jobs, { where: [["status", "==", "submitted"], ["autoReleaseAt", "<", new Date()]], limit: 20 });
  for (const d of due) {
    try {
      const j = await ctx.fs.transaction((tx) => releaseJob(tx, d.data.id, ["submitted"]));
      await notify(ctx, j.workerId as number, { type: "job", title: "You were paid", body: `"${j.title}" was released to you automatically.`, link: LINK });
      await notify(ctx, j.posterId, { type: "job", title: "Job paid automatically", body: `You didn't respond for 3 days, so "${j.title}" was paid out and the file is yours to download.`, link: LINK });
    } catch (e) {
      console.error("auto release skipped", d.data.id, e);
    }
  }
}

export async function createJob(ctx: Ctx, actor: { id: number }, input: { title: string; description: string; category: string; priceKobo: number; neededInDays?: number | null }) {
  const today = await ctx.fs.aggregate(C.jobs, { where: [["posterId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 24 * 3600_000)]] }, [{ alias: "n", count: true }]);
  if (today.n >= MAX_JOBS_PER_DAY) throw new HttpError(429, `You can post up to ${MAX_JOBS_PER_DAY} jobs a day.`);
  const now = new Date();
  return ctx.fs.transaction(async (tx) => {
    const id = await nextNumericId(tx, "jobs");
    tx.write({ type: "set", path: jobPath(id), mustNotExist: true, data: { id, posterId: actor.id, title: input.title, description: input.description, category: input.category, priceKobo: input.priceKobo, neededBy: input.neededInDays ? new Date(Date.now() + input.neededInDays * 24 * 3600_000) : null, status: "open", workerId: null, agreedHours: null, dueAt: null, feeKobo: 0, workerKobo: 0, fileKey: null, fileName: null, fileSize: null, submitNote: null, submittedAt: null, autoReleaseAt: null, revisions: 0, revisionNote: null, disputeBy: null, disputeReason: null, resolution: null, paidAt: null, createdAt: now, updatedAt: now } satisfies JobDoc });
    return { id };
  });
}

// "I can do it": a worker shows interest with the time they need. Sending again updates the same bid.
export async function placeBid(ctx: Ctx, actor: { id: number; displayName: string }, input: { jobId: number; hours: number; message?: string }) {
  const job = (await ctx.fs.get<JobDoc>(jobPath(input.jobId)))?.data;
  if (!job || job.status !== "open") throw new HttpError(404, "This job is no longer open.");
  if (job.posterId === actor.id) throw new HttpError(400, "You can't bid on your own job.");
  const path = `${C.jobBids}/${job.id}_${actor.id}`;
  const isNew = await ctx.fs.transaction(async (tx) => {
    const ex = await tx.get<BidDoc>(path);
    if (ex) {
      tx.write({ type: "update", path, data: { hours: input.hours, message: input.message ?? "" } });
      return false;
    }
    const id = await nextNumericId(tx, "jobBids");
    tx.write({ type: "set", path, mustNotExist: true, data: { id, jobId: job.id, workerId: actor.id, hours: input.hours, message: input.message ?? "", createdAt: new Date() } });
    return true;
  });
  if (isNew) await notify(ctx, job.posterId, { type: "job", title: "Someone can do your job", body: `${actor.displayName} can finish "${job.title}" in ${formatHours(input.hours)}.`, link: LINK });
}

export async function jobUploadSlot(ctx: Ctx, actor: { id: number }, input: { jobId: number; fileType: JobFileType; sizeBytes: number }) {
  const j = (await ctx.fs.get<JobDoc>(jobPath(input.jobId)))?.data;
  if (!j || j.workerId !== actor.id || j.status !== "assigned") throw new HttpError(403, "You can't deliver work for this job.");
  const fileKey = `job-file/${input.jobId}/${actor.id}/${crypto.randomUUID()}.${input.fileType}`;
  const res = await uploadSlot(ctx, { visibility: "private", filename: fileKey, contentType: JOB_FILE_TYPES[input.fileType], sizeBytes: input.sizeBytes });
  if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
  return { presignedUrl: res.presignedUrl, headers: res.headers, fileKey };
}

// Confirms the delivered file really arrived, is not too big, and really is the type it claims.
async function assertJobFileUploaded(ctx: Ctx, key: string, type: JobFileType): Promise<number> {
  const info = await getInfo(ctx, { visibility: "private", filename: key });
  if (!info.exists) throw new HttpError(400, "Your file didn't finish uploading. Please upload it again.");
  if (info.sizeBytes > MAX_JOB_FILE_BYTES) throw new HttpError(400, "The file is too large (20 MB maximum).");
  const bytes = await readBytes(ctx, { visibility: "private", filename: key }, 8);
  if (bytes && !jobFileBytesMatch(type, bytes)) throw new HttpError(400, "That file isn't a valid " + type.toUpperCase() + " file.");
  return info.sizeBytes;
}

export type JobAction =
  | { jobId: number; action: "accept"; bidId: number }
  | { jobId: number; action: "cancel" }
  | { jobId: number; action: "submit"; fileKey: string; fileName: string; note?: string }
  | { jobId: number; action: "approve" }
  | { jobId: number; action: "revision"; note: string }
  | { jobId: number; action: "dispute"; reason: string }
  | { jobId: number; action: "refund" };

export async function jobAct(ctx: Ctx, actor: { id: number; role: string }, input: JobAction) {
  const path = jobPath(input.jobId);
  const job = (await ctx.fs.get<JobDoc>(path))?.data;
  if (!job) throw new HttpError(404, "Job not found");
  const isPoster = job.posterId === actor.id;
  const isWorker = job.workerId === actor.id;
  switch (input.action) {
    case "accept": {
      if (!isPoster || actor.role === "admin") throw new HttpError(403, "Only the person who posted the job can choose a worker.");
      const bid = (await ctx.fs.query<BidDoc>(C.jobBids, { where: [["id", "==", input.bidId], ["jobId", "==", job.id]], limit: 1 }))[0]?.data;
      if (!bid) throw new HttpError(404, "That offer was not found.");
      const { feeKobo, workerKobo } = splitJobPrice(job.priceKobo);
      try {
        await ctx.fs.transaction(async (tx) => {
          const cur = (await tx.get<JobDoc>(path))!.data;
          if (cur.status !== "open") throw new HttpError(409, "This job already has a worker.");
          await applyLedger(tx, [{ userId: actor.id, kind: "job_escrow", amountKobo: -cur.priceKobo, note: `Held for job: ${job.title}`.slice(0, 120) }]);
          tx.write({ type: "update", path, data: { status: "assigned", workerId: bid.workerId, agreedHours: bid.hours, dueAt: dueFromHours(bid.hours), feeKobo, workerKobo, updatedAt: new Date() } });
          tx.write(notificationWrite(bid.workerId, { type: "job", title: "You got the job", body: `"${job.title}" is yours. Deliver within ${formatHours(bid.hours)}. The payment is already held safely.`, link: LINK }));
        });
      } catch (e) {
        if (e instanceof InsufficientFundsError) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
        throw e;
      }
      const others = await ctx.fs.query<BidDoc>(C.jobBids, { where: [["jobId", "==", job.id]], limit: 100 });
      for (const o of others) if (o.data.workerId !== bid.workerId) await notify(ctx, o.data.workerId, { type: "job", title: "Job taken", body: `"${job.title}" went to another worker.`, link: LINK });
      break;
    }
    case "cancel": {
      if (!(isPoster || actor.role === "admin")) throw new HttpError(403, "You can't cancel this job.");
      await ctx.fs.transaction(async (tx) => {
        const cur = (await tx.get<JobDoc>(path))!.data;
        if (cur.status !== "open") throw new HttpError(409, "Only a job with no worker yet can be cancelled. Use the dispute button otherwise.");
        tx.write({ type: "update", path, data: { status: "cancelled", updatedAt: new Date() } });
      });
      break;
    }
    case "submit": {
      if (!isWorker) throw new HttpError(403, "Only the chosen worker can deliver this job.");
      if (job.status !== "assigned") throw new HttpError(409, "This job isn't waiting for your delivery.");
      const type = jobFileTypeOf(input.fileKey);
      if (!type || !input.fileKey.startsWith(`job-file/${job.id}/${actor.id}/`)) throw new HttpError(400, "That file isn't valid. Please upload it again.");
      const size = await assertJobFileUploaded(ctx, input.fileKey, type);
      const now = new Date();
      await ctx.fs.transaction(async (tx) => {
        if ((await tx.get<JobDoc>(path))!.data.status !== "assigned") throw new HttpError(409, "This job isn't waiting for your delivery.");
        tx.write({ type: "update", path, data: { status: "submitted", fileKey: input.fileKey, fileName: input.fileName, fileSize: size, submitNote: input.note ?? null, submittedAt: now, autoReleaseAt: autoReleaseAt(now), updatedAt: now } });
      });
      await notify(ctx, job.posterId, { type: "job", title: "Your job was delivered", body: `"${job.title}" is ready. Approve it to pay and download the file.`, link: LINK });
      break;
    }
    case "approve": {
      if (!isPoster) throw new HttpError(403, "Only the person who posted the job can approve it.");
      const j = await ctx.fs.transaction((tx) => releaseJob(tx, job.id, ["submitted"]));
      await notify(ctx, j.workerId as number, { type: "job", title: "You were paid", body: `"${j.title}" was approved. The money is in your wallet and can be withdrawn.`, link: LINK });
      break;
    }
    case "revision": {
      if (!isPoster) throw new HttpError(403, "Only the person who posted the job can ask for changes.");
      if (job.status !== "submitted") throw new HttpError(409, "There is no delivery to review.");
      if (job.revisions >= MAX_REVISIONS) throw new HttpError(400, "You've used both changes. Approve the work or open a dispute.");
      await ctx.fs.transaction(async (tx) => {
        if ((await tx.get<JobDoc>(path))!.data.status !== "submitted") throw new HttpError(409, "There is no delivery to review.");
        tx.write({ type: "update", path, data: { status: "assigned", revisions: job.revisions + 1, revisionNote: input.note, dueAt: dueFromHours(24), autoReleaseAt: null, updatedAt: new Date() } });
      });
      await notify(ctx, job.workerId as number, { type: "job", title: "Changes requested", body: `"${job.title}": ${input.note}`.slice(0, 200), link: LINK });
      break;
    }
    case "dispute": {
      if (!isPoster && !isWorker) throw new HttpError(403, "You can't dispute this job.");
      await ctx.fs.transaction(async (tx) => {
        const cur = (await tx.get<JobDoc>(path))!.data;
        if (!["assigned", "submitted"].includes(cur.status)) throw new HttpError(409, "This job can't be disputed now.");
        tx.write({ type: "update", path, data: { status: "disputed", disputeBy: actor.id, disputeReason: input.reason, autoReleaseAt: null, updatedAt: new Date() } });
      });
      await notify(ctx, isPoster ? (job.workerId as number) : job.posterId, { type: "job", title: "A dispute was opened", body: `"${job.title}" is with Klassroot for a decision. The money stays held until then.`, link: LINK });
      break;
    }
    case "refund": {
      if (!isPoster) throw new HttpError(403, "Only the person who posted the job can take the money back.");
      if (!canRefundOverdue(job)) throw new HttpError(400, "You can only take the money back when the worker is more than a day late.");
      await ctx.fs.transaction((tx) => refundJob(tx, job.id, ["assigned"]));
      if (job.workerId) await notify(ctx, job.workerId, { type: "job", title: "Job cancelled", body: `"${job.title}" was cancelled because the deadline passed.`, link: LINK });
      break;
    }
  }
  return { ok: true as const };
}

// ---- reading ----
export async function buildCards(ctx: Ctx, jobs: JobDoc[], actor: { id: number; role: string }) {
  const users = await getUsers(ctx, jobs.flatMap((j) => [j.posterId, ...(j.workerId ? [j.workerId] : [])]));
  const name = (id: number | null) => {
    const u = id === null ? undefined : users.get(id);
    return u ? publicName(u, actor.role) : "Member";
  };
  return Promise.all(jobs.map(async (j) => {
    const [count, mine] = await Promise.all([ctx.fs.aggregate(C.jobBids, { where: [["jobId", "==", j.id]] }, [{ alias: "n", count: true }]), ctx.fs.get<BidDoc>(`${C.jobBids}/${j.id}_${actor.id}`)]);
    return { id: j.id, title: j.title, category: j.category, priceKobo: j.priceKobo, neededBy: iso(j.neededBy), status: j.status, createdAt: j.createdAt.toISOString(), posterId: j.posterId, posterName: name(j.posterId), workerName: j.workerId ? name(j.workerId) : null, bidCount: count.n, isMine: j.posterId === actor.id, myBidHours: mine?.data.hours ?? null, agreedHours: j.agreedHours, dueAt: iso(j.dueAt) };
  }));
}

const PAGE = 20;
// Open jobs anyone can bid on, newest first. (Text search looks through the newest 300 open jobs.)
export async function listJobs(ctx: Ctx, actor: { id: number; role: string }, input: { category?: string; q?: string; page?: number }) {
  await settleDueJobs(ctx);
  const where: [string, "==", unknown][] = [["status", "==", "open"]];
  if (input.category) where.push(["category", "==", input.category]);
  let rows = (await ctx.fs.query<JobDoc>(C.jobs, { where, orderBy: [["id", "desc"]], limit: input.q ? 300 : (input.page ?? 0) * PAGE + PAGE + 1 })).map((d) => d.data);
  if (input.q) {
    const q = input.q.toLowerCase();
    rows = rows.filter((j) => j.title.toLowerCase().includes(q) || j.description.toLowerCase().includes(q));
  }
  const slice = rows.slice((input.page ?? 0) * PAGE, (input.page ?? 0) * PAGE + PAGE + 1);
  return { jobs: await buildCards(ctx, slice.slice(0, PAGE), actor), hasMore: slice.length > PAGE };
}

// Jobs I posted, and jobs I am doing or have bid on.
export async function myJobs(ctx: Ctx, actor: { id: number; role: string }) {
  await settleDueJobs(ctx);
  const [posted, doing, bids, earned] = await Promise.all([
    ctx.fs.query<JobDoc>(C.jobs, { where: [["posterId", "==", actor.id]], orderBy: [["id", "desc"]], limit: 100 }),
    ctx.fs.query<JobDoc>(C.jobs, { where: [["workerId", "==", actor.id]], orderBy: [["id", "desc"]], limit: 100 }),
    ctx.fs.query<BidDoc>(C.jobBids, { where: [["workerId", "==", actor.id]], limit: 100 }),
    ctx.fs.aggregate(C.ledger, { where: [["userId", "==", actor.id], ["kind", "==", "job_earning"]] }, [{ alias: "s", sumField: "amountKobo" }]),
  ]);
  const bidJobs = await Promise.all(bids.map((b) => ctx.fs.get<JobDoc>(jobPath(b.data.jobId))));
  const working = new Map<number, JobDoc>();
  for (const j of [...doing.map((d) => d.data), ...bidJobs.filter((d): d is NonNullable<typeof d> => !!d).map((d) => d.data)]) working.set(j.id, j);
  return {
    posted: await buildCards(ctx, posted.map((d) => d.data), actor),
    working: await buildCards(ctx, [...working.values()].sort((a, b) => b.id - a.id).slice(0, 100), actor),
    earnedKobo: earned.s,
  };
}

export async function jobDetail(ctx: Ctx, actor: { id: number; role: string }, jobId: number) {
  await settleDueJobs(ctx);
  const j = (await ctx.fs.get<JobDoc>(jobPath(jobId)))?.data;
  if (!j) throw new HttpError(404, "Job not found");
  const isAdmin = actor.role === "admin";
  const isPoster = j.posterId === actor.id;
  const isWorker = j.workerId === actor.id;
  if (j.status !== "open" && !isPoster && !isWorker && !isAdmin) throw new HttpError(404, "This job is no longer available.");
  const bidRows = (await ctx.fs.query<BidDoc>(C.jobBids, { where: [["jobId", "==", j.id], ...(isPoster || isAdmin ? [] : ([["workerId", "==", actor.id]] as [string, "==", unknown][]))], limit: 100 })).map((d) => d.data).sort((a, b) => a.hours - b.hours || a.id - b.id);
  const users = await getUsers(ctx, [j.posterId, ...(j.workerId ? [j.workerId] : []), ...bidRows.map((b) => b.workerId)]);
  const name = (id: number) => { const u = users.get(id); return u ? publicName(u, actor.role) : "Member"; };
  const involved = isPoster || isWorker || isAdmin;
  return {
    id: j.id, title: j.title, description: j.description, category: j.category, priceKobo: j.priceKobo, neededBy: iso(j.neededBy), status: j.status, createdAt: j.createdAt.toISOString(),
    posterId: j.posterId, posterName: name(j.posterId), workerId: j.workerId, workerName: j.workerId ? name(j.workerId) : null, isPoster, isWorker, isAdmin,
    bids: bidRows.map((b) => ({ id: b.id, workerId: b.workerId, workerName: name(b.workerId), hours: b.hours, message: b.message, createdAt: b.createdAt.toISOString() })),
    agreedHours: j.agreedHours, dueAt: iso(j.dueAt), feeKobo: j.feeKobo, workerKobo: j.workerKobo, submittedAt: iso(j.submittedAt),
    submitNote: involved ? j.submitNote : null, fileName: involved ? j.fileName : null, fileSize: involved ? j.fileSize : null, autoReleaseAt: iso(j.autoReleaseAt),
    revisions: j.revisions, maxRevisions: MAX_REVISIONS, revisionNote: involved ? j.revisionNote : null, disputeReason: involved ? j.disputeReason : null,
    disputedByMe: j.disputeBy === actor.id, resolution: involved ? j.resolution : null, canRefundOverdue: isPoster && canRefundOverdue(j),
    canDownload: !!j.fileKey && (isAdmin || isWorker || (isPoster && j.status === "paid")),
  };
}

// The poster gets the file only once the job is paid. The worker and admins can always open it.
export async function jobDownload(ctx: Ctx, actor: { id: number; role: string }, jobId: number) {
  const j = (await ctx.fs.get<JobDoc>(jobPath(jobId)))?.data;
  if (!j || !j.fileKey) throw new HttpError(404, "There is no file yet.");
  const ok = actor.role === "admin" || j.workerId === actor.id || (j.posterId === actor.id && j.status === "paid");
  if (!ok) throw new HttpError(403, j.posterId === actor.id ? "Approve and pay for the work to download it." : "You can't open this file.");
  return { url: await signedPrivateUrl(ctx, j.fileKey, 300), fileName: j.fileName ?? "work" };
}
