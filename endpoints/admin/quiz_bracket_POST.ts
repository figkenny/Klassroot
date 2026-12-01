import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { notify } from "../../helpers/notify";
import { closeEnrolment, closeOpenRound, generateBracket, openNextRound, saveNotices, type Notice } from "../../helpers/quizEngine";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./quiz_bracket_POST.schema";

// Admin controls for a knockout competition: close enrolment, run the qualifying round (which builds the bracket when
// it is closed), then open and close each knockout round. Nothing here can regenerate or erase a bracket.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const ok = (message: string) => ({ ok: true, message }) satisfies OutputType;
    const notices: Notice[] = [];

    const message = await db.transaction().execute(async (trx) => {
      const comp = await trx.selectFrom("quizCompetitions").selectAll().where("id", "=", input.competitionId).forUpdate().executeTakeFirst();
      if (!comp) throw new HttpError(404, "Competition not found.");
      if (comp.format !== "knockout") throw new HttpError(400, "This older competition uses the group format and can't be run with the bracket controls.");
      if (comp.stage === "completed" || comp.stage === "cancelled") throw new HttpError(400, "This competition is already finished.");

      if (input.action === "set_seeded") {
        const started = await trx.selectFrom("quizBrackets").select("id").where("competitionId", "=", comp.id).executeTakeFirst();
        if (started) throw new HttpError(400, "The bracket already exists, so seeding can't be changed.");
        await trx.updateTable("quizCompetitions").set({ seeded: input.seeded }).where("id", "=", comp.id).execute();
        return input.seeded ? "Seeding is on: higher-ranked participants get byes and the easier draw." : "Seeding is off: places are drawn at random.";
      }

      if (input.action === "close_enrolment") {
        if (comp.stage !== "registration") throw new HttpError(400, "Enrolment is already closed.");
        const n = await closeEnrolment(trx, comp.id);
        await logAudit(trx, { actorId: actor.id, action: "quiz_close_enrolment", targetType: "quiz", targetId: comp.id, detail: `${n} participants` });
        const people = await trx.selectFrom("quizEntries").select("userId").where("competitionId", "=", comp.id).execute();
        people.forEach((p) => notices.push({ userId: p.userId, title: "Enrolment is closed", body: `${comp.title}: ${n} participants are confirmed. The qualifying round comes next.` }));
        return n < 2
          ? `Enrolment closed with ${n} participant(s). At least 2 are needed to run the competition, so cancel it to refund everyone.`
          : `Enrolment closed. ${n} confirmed participants. Now open the qualifying round.`;
      }

      if (input.action === "open_round") {
        if (comp.roundOpen) throw new HttpError(400, "A round is already open.");
        if (comp.stage === "registration") throw new HttpError(400, "Close enrolment first.");
        if (comp.stage === "enrolment_closed") {
          const entries = await trx.selectFrom("quizEntries").select("userId").where("competitionId", "=", comp.id).execute();
          if (entries.length < 2) throw new HttpError(400, "At least 2 confirmed participants are needed. Cancel the competition to refund everyone.");
          const q = await trx.selectFrom("quizQuestions").select("id").where("competitionId", "=", comp.id).where("stage", "=", "state_round").limit(1).execute();
          if (q.length === 0) throw new HttpError(400, "Add questions for the Qualifying round first.");
          await trx.updateTable("quizCompetitions").set({ stage: "state_round", roundOpen: true }).where("id", "=", comp.id).execute();
          await logAudit(trx, { actorId: actor.id, action: "quiz_open_round", targetType: "quiz", targetId: comp.id, detail: "qualifying" });
          entries.forEach((p) => notices.push({ userId: p.userId, title: "Qualifying round is open", body: `${comp.title}: go to the Quiz Arena and play now. Your score decides your place in the bracket.` }));
          return "The qualifying round is open.";
        }
        if (comp.stage === "knockout") {
          const r = await openNextRound(trx, comp);
          notices.push(...r.notices);
          await logAudit(trx, { actorId: actor.id, action: "quiz_open_round", targetType: "quiz", targetId: comp.id, detail: r.label });
          return `${r.label} is open.`;
        }
        throw new HttpError(400, "There is no round waiting to be opened.");
      }

      // close_round
      if (!comp.roundOpen) throw new HttpError(400, "No round is open.");
      if (comp.stage === "state_round") {
        await trx.updateTable("quizCompetitions").set({ roundOpen: false }).where("id", "=", comp.id).execute();
        const g = await generateBracket(trx, comp, actor.id);
        notices.push(...g.notices);
        await logAudit(trx, { actorId: actor.id, action: "quiz_bracket_generated", targetType: "quiz", targetId: comp.id, detail: g.summary });
        return `Qualifying round closed and the bracket is built (${g.summary}). Open the first knockout round when you are ready.`;
      }
      if (comp.stage === "knockout") {
        const r = await closeOpenRound(trx, comp);
        notices.push(...r.notices);
        await logAudit(trx, { actorId: actor.id, action: "quiz_close_round", targetType: "quiz", targetId: comp.id, detail: r.message });
        return r.message;
      }
      throw new HttpError(400, "No round is open.");
    });

    // notices are saved after the competition work has safely committed
    try {
      await db.transaction().execute((trx) => saveNotices(trx, notices));
    } catch (e) {
      console.error("quiz notices failed", e);
    }
    void notify;
    return ok(message);
  });
}