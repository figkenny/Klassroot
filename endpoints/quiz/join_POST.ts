import { db } from "../../helpers/db";
import { getBalanceKobo } from "../../helpers/getBalanceKobo";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./join_POST.schema";

// Pays the entry fee from the wallet and registers the student for their state.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role === "admin") throw new HttpError(400, "Admins cannot enter competitions.");
    await db.transaction().execute(async (trx) => {
      await trx.selectFrom("users").select("id").where("id", "=", actor.id).forUpdate().execute();
      const comp = await trx.selectFrom("quizCompetitions").selectAll().where("id", "=", input.competitionId).forUpdate().executeTakeFirst();
      if (!comp) throw new HttpError(404, "Competition not found.");
      if (comp.stage !== "registration") throw new HttpError(400, "Registration for this competition is closed.");
      const existing = await trx.selectFrom("quizEntries").select("id").where("competitionId", "=", comp.id).where("userId", "=", actor.id).executeTakeFirst();
      if (existing) throw new HttpError(400, "You have already entered this competition.");
      // Sponsored quizzes are free for students: nothing is charged and nothing is added to the prize money
      // (the sponsor's fund is the prize money).
      if (comp.sponsored) {
        if (comp.sponsorId === actor.id) throw new HttpError(400, "You sponsor this quiz, so you can't also enter it.");
        await trx.insertInto("quizEntries").values({ competitionId: comp.id, userId: actor.id, paidKobo: 0 }).execute();
        return;
      }
      if ((await getBalanceKobo(trx, actor.id)) < comp.entryFeeKobo) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
      await trx.insertInto("ledgerEntries").values({ userId: actor.id, kind: "quiz_entry", amountKobo: -comp.entryFeeKobo, note: `Quiz entry: ${comp.title}`.slice(0, 120) }).execute();
      await trx.insertInto("quizEntries").values({ competitionId: comp.id, userId: actor.id, paidKobo: comp.entryFeeKobo }).execute();
      await trx.updateTable("quizCompetitions").set({ totalCollectedKobo: comp.totalCollectedKobo + comp.entryFeeKobo }).where("id", "=", comp.id).execute();
    });
    return { ok: true } satisfies OutputType;
  });
}