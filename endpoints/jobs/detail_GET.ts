import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { MAX_REVISIONS, canRefundOverdue } from "../../helpers/jobRules";
import { settleDueJobs } from "../../helpers/jobsEngine";
import { publicName } from "../../helpers/publicName";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./detail_GET.schema";

const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await settleDueJobs();
    const j = await db.selectFrom("jobs").selectAll().where("id", "=", input.jobId).executeTakeFirst();
    if (!j) throw new HttpError(404, "Job not found");
    const isAdmin = actor.role === "admin";
    const isPoster = j.posterId === actor.id;
    const isWorker = j.workerId === actor.id;
    // a job that is no longer open is private to the two people involved (and admins)
    if (j.status !== "open" && !isPoster && !isWorker && !isAdmin) throw new HttpError(404, "This job is no longer available.");

    const bidRows = await db
      .selectFrom("jobBids")
      .select(["id", "workerId", "hours", "message", "createdAt"])
      .where("jobId", "=", j.id)
      .$if(!isPoster && !isAdmin, (qb) => qb.where("workerId", "=", actor.id))
      .orderBy("hours")
      .orderBy("id")
      .limit(100)
      .execute();
    const ids = Array.from(new Set([j.posterId, ...(j.workerId ? [j.workerId] : []), ...bidRows.map((b) => b.workerId)]));
    const users = await db.selectFrom("users").select(["id", "displayName", "role"]).where("id", "in", ids).execute();
    const name = (id: number) => {
      const u = users.find((x) => x.id === id);
      return u ? publicName(u, actor.role) : "Member";
    };

    return {
      id: j.id,
      title: j.title,
      description: j.description,
      category: j.category,
      priceKobo: j.priceKobo,
      neededBy: iso(j.neededBy),
      status: j.status,
      createdAt: iso(j.createdAt) as string,
      posterId: j.posterId,
      posterName: name(j.posterId),
      workerId: j.workerId,
      workerName: j.workerId ? name(j.workerId) : null,
      isPoster,
      isWorker,
      isAdmin,
      bids: bidRows.map((b) => ({ id: b.id, workerId: b.workerId, workerName: name(b.workerId), hours: b.hours, message: b.message, createdAt: iso(b.createdAt) as string })),
      agreedHours: j.agreedHours,
      dueAt: iso(j.dueAt),
      feeKobo: j.feeKobo,
      workerKobo: j.workerKobo,
      submittedAt: iso(j.submittedAt),
      submitNote: isPoster || isWorker || isAdmin ? j.submitNote : null,
      fileName: isPoster || isWorker || isAdmin ? j.fileName : null,
      fileSize: isPoster || isWorker || isAdmin ? j.fileSize : null,
      autoReleaseAt: iso(j.autoReleaseAt),
      revisions: j.revisions,
      maxRevisions: MAX_REVISIONS,
      revisionNote: isPoster || isWorker || isAdmin ? j.revisionNote : null,
      disputeReason: isPoster || isWorker || isAdmin ? j.disputeReason : null,
      disputedByMe: j.disputeBy === actor.id,
      resolution: isPoster || isWorker || isAdmin ? j.resolution : null,
      canRefundOverdue: isPoster && canRefundOverdue(j),
      canDownload: !!j.fileKey && (isAdmin || isWorker || (isPoster && j.status === "paid")),
    } satisfies OutputType;
  });
}
