import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { computeQuizPayouts, PLAY_STAGES, poolPercentFor, stageLabel } from "../../helpers/quizRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { QuizStage } from "../../helpers/schema";
import { schema, type OutputType } from "./quiz_POST.schema";

const NEXT: Record<string, QuizStage> = { state_round: "quarter_final", quarter_final: "semi_final", semi_final: "final", final: "completed" };
const isPlay = (s: string) => (PLAY_STAGES as readonly string[]).includes(s);

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const ok = (message: string) => ({ ok: true, message }) satisfies OutputType;

    if (input.action === "create") {
      const row = await db.insertInto("quizCompetitions").values({
        title: input.title, description: input.description, entryFeeKobo: input.entryFeeNaira * 100, secondsPerRound: input.secondsPerRound,
        advancePerState: input.advancePerState, groupSize: input.groupSize, quarterAdvance: input.quarterAdvance, semiAdvance: input.semiAdvance, seeded: input.seeded, createdBy: actor.id,
      }).returning("id").executeTakeFirstOrThrow();
      await logAudit(db, { actorId: actor.id, action: "quiz_create", targetType: "quiz", targetId: row.id });
      return ok("Competition created. Add questions for the Qualifying round and the knockout rounds. When registration is done, close enrolment and the bracket is built automatically after the qualifying round.");
    }

    if (input.action === "add_questions") {
      const rows: { competitionId: number; stage: QuizStage; question: string; options: string[]; correctIndex: number }[] = [];
      for (const [i, raw] of input.lines.split("\n").map((l) => l.trim()).filter(Boolean).entries()) {
        const p = raw.split("|").map((x) => x.trim());
        const correct = Number(p[p.length - 1]) - 1;
        const options = p.slice(1, -1);
        if (p.length < 4 || options.length > 6 || !Number.isInteger(correct) || correct < 0 || correct >= options.length || !p[0] || options.some((o) => !o)) {
          throw new HttpError(400, `Line ${i + 1} is not valid. Use: question | option A | option B | option C | option D | number of the right option`);
        }
        rows.push({ competitionId: input.competitionId, stage: input.stage, question: p[0], options, correctIndex: correct });
      }
      const comp = await db.selectFrom("quizCompetitions").select("stage").where("id", "=", input.competitionId).executeTakeFirst();
      if (!comp) throw new HttpError(404, "Competition not found.");
      await db.insertInto("quizQuestions").values(rows).execute();
      return ok(`${rows.length} question(s) added to the ${stageLabel[input.stage]}.`);
    }

    if (input.action === "delete_question" || input.action === "update_question") {
      const q = await db.selectFrom("quizQuestions").select(["competitionId", "stage"]).where("id", "=", input.questionId).executeTakeFirst();
      if (!q) throw new HttpError(404, "Question not found.");
      const used = await db.selectFrom("quizAttempts").select("id").where("competitionId", "=", q.competitionId).where("stage", "=", q.stage).limit(1).execute();
      if (used.length > 0) throw new HttpError(400, "Students have already played this round, so its questions are locked.");
      if (input.action === "delete_question") {
        await db.deleteFrom("quizQuestions").where("id", "=", input.questionId).execute();
        return ok("Question deleted.");
      }
      const p = input.line.split("|").map((x) => x.trim());
      const correct = Number(p[p.length - 1]) - 1;
      const options = p.slice(1, -1);
      if (p.length < 4 || options.length > 6 || !Number.isInteger(correct) || correct < 0 || correct >= options.length || !p[0] || options.some((o) => !o)) {
        throw new HttpError(400, "Use: question | option A | option B | option C | option D | number of the right option");
      }
      await db.updateTable("quizQuestions").set({ question: p[0], options, correctIndex: correct }).where("id", "=", input.questionId).execute();
      return ok("Question updated.");
    }

    if (input.action === "update_settings") {
      const c = await db.selectFrom("quizCompetitions").select("stage").where("id", "=", input.competitionId).executeTakeFirst();
      if (!c) throw new HttpError(404, "Competition not found.");
      if (c.stage !== "registration" && c.stage !== "enrolment_closed") throw new HttpError(400, "Settings can only be changed before the first round opens.");
      await db.updateTable("quizCompetitions").set({ secondsPerRound: input.secondsPerRound, groupSize: input.groupSize, advancePerState: input.advancePerState, quarterAdvance: input.quarterAdvance, semiAdvance: input.semiAdvance, ...(input.seeded === undefined ? {} : { seeded: input.seeded }) }).where("id", "=", input.competitionId).execute();
      return ok("Settings saved.");
    }

    if (input.action === "delete") {
      // Only a competition nobody enrolled in can be deleted. Anything with entries keeps its records (use Cancel to refund).
      await db.transaction().execute(async (trx) => {
        const comp = await trx.selectFrom("quizCompetitions").select(["id", "title", "sponsored"]).where("id", "=", input.competitionId).forUpdate().executeTakeFirst();
        if (!comp) throw new HttpError(404, "Competition not found.");
        if (comp.sponsored) throw new HttpError(400, "This quiz holds a sponsor's money. Cancel it instead so the sponsor is refunded.");
        const entries = await trx.selectFrom("quizEntries").select("id").where("competitionId", "=", comp.id).limit(1).execute();
        if (entries.length > 0) throw new HttpError(400, "Students have enrolled in this competition, so it can't be deleted. Cancel it instead to refund them.");
        const played = await trx.selectFrom("quizAttempts").select("id").where("competitionId", "=", comp.id).limit(1).execute();
        if (played.length > 0) throw new HttpError(400, "This competition already has recorded attempts, so it can't be deleted.");
        await trx.deleteFrom("quizDraws").where("competitionId", "=", comp.id).execute();
        await trx.deleteFrom("quizMatches").where("competitionId", "=", comp.id).execute();
        await trx.deleteFrom("quizRounds").where("competitionId", "=", comp.id).execute();
        await trx.deleteFrom("quizRankings").where("competitionId", "=", comp.id).execute();
        await trx.deleteFrom("quizBrackets").where("competitionId", "=", comp.id).execute();
        await trx.deleteFrom("quizQuestions").where("competitionId", "=", comp.id).execute();
        await trx.deleteFrom("quizCompetitions").where("id", "=", comp.id).execute();
        await logAudit(trx, { actorId: actor.id, action: "quiz_delete", targetType: "quiz", targetId: comp.id, detail: comp.title });
      });
      return ok("Competition deleted.");
    }

    const notices: { userId: number; title: string; body: string }[] = [];
    const message = await db.transaction().execute(async (trx) => {
      const comp = await trx.selectFrom("quizCompetitions").selectAll().where("id", "=", input.competitionId).forUpdate().executeTakeFirst();
      if (!comp) throw new HttpError(404, "Competition not found.");
      if (comp.format === "knockout" && (input.action === "open_round" || input.action === "close_round")) {
        throw new HttpError(400, "This competition runs on the knockout bracket. Use the enrolment and bracket controls instead.");
      }

      if (input.action === "open_round") {
        const stage: QuizStage = comp.stage === "registration" ? "state_round" : comp.stage;
        if (!isPlay(stage) || comp.roundOpen) throw new HttpError(400, "There is no round waiting to be opened.");
        const q = await trx.selectFrom("quizQuestions").select("id").where("competitionId", "=", comp.id).where("stage", "=", stage).limit(1).execute();
        if (q.length === 0) throw new HttpError(400, `Add questions for the ${stageLabel[stage]} first.`);
        const players = await trx.selectFrom("quizEntries").select(["id", "userId"]).where("competitionId", "=", comp.id).where("active", "=", true).execute();
        if (players.length < 2) throw new HttpError(400, "At least 2 students must have entered.");
        if (comp.stage === "registration") {
          // Random draw: shuffle everyone, then deal them evenly into groups of about groupSize.
          const shuffled = [...players].sort(() => Math.random() - 0.5);
          const groups = Math.max(1, Math.round(shuffled.length / comp.groupSize));
          for (const [i, p] of shuffled.entries()) await trx.updateTable("quizEntries").set({ groupNo: (i % groups) + 1 }).where("id", "=", p.id).execute();
        }
        await trx.updateTable("quizCompetitions").set({ stage, roundOpen: true }).where("id", "=", comp.id).execute();
        await logAudit(trx, { actorId: actor.id, action: "quiz_open_round", targetType: "quiz", targetId: comp.id, detail: stage });
        players.forEach((p) => notices.push({ userId: p.userId, title: `${stageLabel[stage]} is open`, body: `${comp.title}: go to Quiz Arena and play now.` }));
        return `${stageLabel[stage]} is open.`;
      }

      if (input.action === "cancel") {
        if (comp.stage === "completed" || comp.stage === "cancelled") throw new HttpError(400, "This competition is already finished.");
        const entries = await trx.selectFrom("quizEntries").select(["userId", "paidKobo"]).where("competitionId", "=", comp.id).execute();
        for (const e of entries) {
          if (e.paidKobo > 0) {
            await trx.insertInto("ledgerEntries").values({ userId: e.userId, kind: "refund", amountKobo: e.paidKobo, note: `Quiz cancelled: ${comp.title}`.slice(0, 120) }).execute();
          }
          notices.push({ userId: e.userId, title: "Competition cancelled", body: `${comp.title} was cancelled${e.paidKobo > 0 ? " and your entry fee was refunded" : ""}.` });
        }
        // a sponsored quiz that is cancelled gives the sponsor their whole fund back
        if (comp.sponsored && comp.sponsorId && comp.sponsorFundKobo > 0) {
          await trx.insertInto("ledgerEntries").values({ userId: comp.sponsorId, kind: "refund", amountKobo: comp.sponsorFundKobo, note: `Sponsored quiz cancelled: ${comp.title}`.slice(0, 120) }).execute();
          notices.push({ userId: comp.sponsorId, title: "Sponsored quiz cancelled", body: `${comp.title} was cancelled and your sponsor fund was returned to your wallet.` });
        }
        await trx.updateTable("quizCompetitions").set({ stage: "cancelled", roundOpen: false }).where("id", "=", comp.id).execute();
        await logAudit(trx, { actorId: actor.id, action: "quiz_cancel", targetType: "quiz", targetId: comp.id });
        return "Competition cancelled and all entry fees refunded.";
      }

      // close_round: rank, advance, eliminate (and pay out after the final)
      if (!comp.roundOpen || !isPlay(comp.stage)) throw new HttpError(400, "No round is open.");
      const stage = comp.stage;
      const limitMs = comp.secondsPerRound * 1000;
      const entries = await trx.selectFrom("quizEntries").selectAll().where("competitionId", "=", comp.id).where("active", "=", true).execute();
      const attempts = await trx.selectFrom("quizAttempts").selectAll().where("competitionId", "=", comp.id).where("stage", "=", stage).execute();
      const ranked = entries
        .map((e) => {
          const a = attempts.find((x) => x.userId === e.userId && x.submittedAt);
          return { e, score: a ? a.score : 0, time: a ? (a.timeMs ?? limitMs) : limitMs };
        })
        .sort((a, b) => b.score - a.score || a.time - b.time || a.e.id - b.e.id);

      const advancing = new Set<number>();
      if (stage === "state_round") {
        const seen: Record<number, number> = {};
        for (const r of ranked) {
          const g = r.e.groupNo ?? 0;
          seen[g] = (seen[g] ?? 0) + 1;
          if (seen[g] <= comp.advancePerState) advancing.add(r.e.id);
        }
      } else if (stage === "quarter_final") ranked.slice(0, comp.quarterAdvance).forEach((r) => advancing.add(r.e.id));
      else if (stage === "semi_final") ranked.slice(0, comp.semiAdvance).forEach((r) => advancing.add(r.e.id));

      for (const [i, r] of ranked.entries()) {
        const through = stage !== "final" && advancing.has(r.e.id);
        const position = stage === "state_round" ? null : i + 1;
        await trx.updateTable("quizEntries").set({ active: through, finalPosition: through ? null : position }).where("id", "=", r.e.id).execute();
        if (through) notices.push({ userId: r.e.userId, title: "You're through!", body: `${comp.title}: you advanced to the ${stageLabel[NEXT[stage]]}.` });
        else if (stage !== "final") notices.push({ userId: r.e.userId, title: "Round over", body: `${comp.title}: you did not advance this time. Thanks for playing!` });
      }

      const next = NEXT[stage];
      if (next !== "completed") {
        await trx.updateTable("quizCompetitions").set({ stage: next, roundOpen: false }).where("id", "=", comp.id).execute();
        await logAudit(trx, { actorId: actor.id, action: "quiz_close_round", targetType: "quiz", targetId: comp.id, detail: stage });
        return `${stageLabel[stage]} closed. ${advancing.size} student(s) moved to the ${stageLabel[next]}.`;
      }

      const placed = await trx.selectFrom("quizEntries").select(["id", "userId", "finalPosition"]).where("competitionId", "=", comp.id).where("finalPosition", "<=", 10).execute();
      const pay = computeQuizPayouts(comp.totalCollectedKobo, placed.map((p) => p.finalPosition ?? 0), poolPercentFor(comp.sponsored));
      for (const p of placed) {
        const prize = pay.prizes[p.finalPosition ?? 0] ?? 0;
        if (prize <= 0) continue;
        await trx.insertInto("ledgerEntries").values({ userId: p.userId, kind: "quiz_prize", amountKobo: prize, note: `Quiz prize (position ${p.finalPosition}): ${comp.title}`.slice(0, 120) }).execute();
        await trx.updateTable("quizEntries").set({ prizeKobo: prize }).where("id", "=", p.id).execute();
        notices.push({ userId: p.userId, title: "You won a prize!", body: `${comp.title}: you finished position ${p.finalPosition} and won ₦${(prize / 100).toLocaleString("en-NG")}.` });
      }
      await trx.updateTable("quizCompetitions").set({ stage: "completed", roundOpen: false, prizePoolKobo: pay.poolKobo, adminShareKobo: pay.adminKobo, completedAt: new Date() }).where("id", "=", comp.id).execute();
      await logAudit(trx, { actorId: actor.id, action: "quiz_complete", targetType: "quiz", targetId: comp.id, detail: `pool ${pay.poolKobo}, admin ${pay.adminKobo}` });
      return "Final closed. Winners have been paid into their wallets.";
    });

    await Promise.all(notices.map((n) => notify(n.userId, { type: "quiz", title: n.title, body: n.body, link: "/quiz" })));
    return ok(message);
  });
}