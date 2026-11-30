import { sql } from "kysely";
import { db } from "./db";
import { publicName } from "./publicName";
import type { JobCard } from "../endpoints/jobs/list_GET.schema";

// Backend only. Turns job rows into the cards shown in the lists (names are public names, never emails).
export async function buildCards(rows: { id: number }[], actor: { id: number; role: string }): Promise<JobCard[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const jobs = await db.selectFrom("jobs").selectAll().where("id", "in", ids).execute();
  const userIds = Array.from(new Set(jobs.flatMap((j) => [j.posterId, j.workerId].filter((x): x is number => x !== null))));
  const users = await db.selectFrom("users").select(["id", "displayName", "role"]).where("id", "in", userIds).execute();
  const counts = await db
    .selectFrom("jobBids")
    .select(["jobId", sql<number>`count(*)::int`.as("n")])
    .where("jobId", "in", ids)
    .groupBy("jobId")
    .execute();
  const mine = await db.selectFrom("jobBids").select(["jobId", "hours"]).where("jobId", "in", ids).where("workerId", "=", actor.id).execute();
  const name = (id: number | null) => {
    const u = users.find((x) => x.id === id);
    return u ? publicName(u, actor.role) : "Member";
  };
  return ids
    .map((id) => jobs.find((j) => j.id === id))
    .filter((j): j is NonNullable<typeof j> => !!j)
    .map((j) => ({
      id: j.id,
      title: j.title,
      category: j.category,
      priceKobo: j.priceKobo,
      neededBy: j.neededBy ? new Date(j.neededBy).toISOString() : null,
      status: j.status,
      createdAt: new Date(j.createdAt).toISOString(),
      posterId: j.posterId,
      posterName: name(j.posterId),
      workerName: j.workerId ? name(j.workerId) : null,
      bidCount: counts.find((c) => c.jobId === j.id)?.n ?? 0,
      isMine: j.posterId === actor.id,
      myBidHours: mine.find((m) => m.jobId === j.id)?.hours ?? null,
      agreedHours: j.agreedHours,
      dueAt: j.dueAt ? new Date(j.dueAt).toISOString() : null,
    }));
}
