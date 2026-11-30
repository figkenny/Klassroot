import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./standings_GET.schema";

// Live scoreboard for the latest round that has been played. Admins always see it; students see it after they have
// submitted that round (so nobody learns scores while still answering).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const last = await db.selectFrom("quizAttempts").select("stage").where("competitionId", "=", input.competitionId).orderBy("startedAt", "desc").limit(1).executeTakeFirst();
    if (!last) return { stage: null, rows: [] } satisfies OutputType;
    if (actor.role !== "admin") {
      const mine = await db.selectFrom("quizAttempts").select("id").where("competitionId", "=", input.competitionId).where("userId", "=", actor.id).where("stage", "=", last.stage).where("submittedAt", "is not", null).executeTakeFirst();
      if (!mine) throw new HttpError(403, "Finish the round to see the standings.");
    }
    const rows = await db
      .selectFrom("quizAttempts as a")
      .innerJoin("users as u", "u.id", "a.userId")
      .innerJoin("quizEntries as e", (j) => j.onRef("e.userId", "=", "a.userId").onRef("e.competitionId", "=", "a.competitionId"))
      .select(["u.displayName", "e.groupNo", "a.score", "a.timeMs", "a.submittedAt"])
      .where("a.competitionId", "=", input.competitionId)
      .where("a.stage", "=", last.stage)
      .execute();
    const sorted = rows
      .map((r) => ({ name: r.displayName, groupNo: r.groupNo, score: r.score, timeMs: r.timeMs, finished: r.submittedAt !== null }))
      .sort((a, b) => Number(b.finished) - Number(a.finished) || b.score - a.score || (a.timeMs ?? 1e12) - (b.timeMs ?? 1e12));
    return { stage: last.stage, rows: sorted.slice(0, 100).map((r, i) => ({ rank: i + 1, ...r })) } satisfies OutputType;
  });
}