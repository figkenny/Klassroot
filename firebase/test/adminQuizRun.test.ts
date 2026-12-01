import assert from "node:assert/strict";
import { makeCtx } from "../context";
import { bracketAction, bracketView, quizAction } from "../adminQuizRun";
import { postLedger, readWallet } from "../money";
import { joinCompetition, playMatch, playRound } from "../quiz";
import { makeFakeFirebase } from "./fakeFirestore";

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log(`  ok  ${name}`); };
const run = async () => {
  const fb = await makeFakeFirebase();
  const ctx = makeCtx({ ...fb.env, JWT_SECRET: "s".repeat(32) }, fb.fetchImpl);
  const names = ["ada", "bayo", "chi", "dayo"];
  names.forEach((n, i) => fb.seed(`users/${i + 1}`, { id: i + 1, email: `${n}@x.com`, emailLower: `${n}@x.com`, displayName: n, role: "user", accountType: "worker", removedAt: null, suspendedUntil: null }));
  const users = names.map((_, i) => ({ id: i + 1, role: "user" }));
  const admin = { id: 99, role: "admin" };
  for (let i = 1; i <= 4; i++) await postLedger(ctx.fs, [{ userId: i, kind: "deposit", amountKobo: 1_000_000 }]);
  const col = (c: string) => [...fb.docs.keys()].filter((p: string) => p.startsWith(c + "/") && p.split("/").length === 2).map((p: string) => fb.read(p) as any);
  const cid = 1;
  console.log("adminQuizRun");
  await test("create and add questions (bad lines rejected)", async () => {
    await quizAction(ctx, admin, { action: "create", title: "Cup", description: "", entryFeeNaira: 1000, secondsPerRound: 60, advancePerState: 3, groupSize: 10, quarterAdvance: 8, semiAdvance: 4, seeded: true });
    await assert.rejects(quizAction(ctx, admin, { action: "add_questions", competitionId: cid, stage: "state_round", lines: "bad line" }), /Line 1/);
    await quizAction(ctx, admin, { action: "add_questions", competitionId: cid, stage: "state_round", lines: "2+2? | 3 | 4 | 5 | 6 | 2\n3+3? | 5 | 6 | 7 | 8 | 2" });
    await quizAction(ctx, admin, { action: "add_questions", competitionId: cid, stage: "final", lines: "1+1? | 1 | 2 | 3 | 4 | 2" });
    assert.equal(col("quizQuestions").length, 3);
  });
  await test("enrolment, qualifying round, bracket", async () => {
    for (const u of users) await joinCompetition(ctx, u, cid);
    await assert.rejects(bracketAction(ctx, admin, { action: "open_round", competitionId: cid }), /Close enrolment/);
    await bracketAction(ctx, admin, { action: "close_enrolment", competitionId: cid });
    await bracketAction(ctx, admin, { action: "open_round", competitionId: cid });
    // ada 2, bayo 1, chi 0 (plays wrong), dayo skips
    const answers: Record<number, number[]> = { 1: [1, 1], 2: [1, 0], 3: [0, 0] };
    for (const [uid, ans] of Object.entries(answers)) {
      const u = users[Number(uid) - 1];
      const s = (await playRound(ctx, u, { action: "start", competitionId: cid })) as { questions: { id: number }[] };
      await playRound(ctx, u, { action: "submit", competitionId: cid, answers: s.questions.map((q, i) => ({ questionId: q.id, choice: ans[i] })) });
    }
    const msg = await bracketAction(ctx, admin, { action: "close_round", competitionId: cid });
    assert.match(msg.message, /bracket is built/);
    await assert.rejects(bracketAction(ctx, admin, { action: "set_seeded", competitionId: cid, seeded: false }), /already exists/);
    const v = await bracketView(ctx, { competitionId: cid, view: "rankings", page: 1 });
    assert.equal(v.rankings.length, 4);
    assert.equal((v.rankings[0] as { name: string }).name, "ada");
    assert.equal(v.competition.stage, "knockout");
    assert.equal(v.bracket?.status, "active");
  });
  await test("rounds run to the final, prizes are paid once", async () => {
    let guard = 0;
    while ((await bracketView(ctx, { competitionId: cid, view: "rankings", page: 1 })).competition.stage === "knockout" && guard++ < 6) {
      await bracketAction(ctx, admin, { action: "open_round", competitionId: cid });
      const ms = col("quizMatches").filter((m) => (m as any).status !== "closed" && !(m as any).isBye && (m as any).aEntryId && (m as any).bEntryId);
      // the first player of every open match plays and answers right
      const entries = col("quizEntries") as any[];
      for (const m of ms as any[]) {
        const e = entries.find((x) => x.id === m.aEntryId);
        const u = users[e.userId - 1];
        const s = (await playMatch(ctx, u, { action: "start", competitionId: cid })) as { questions: { id: number }[] };
        await playMatch(ctx, u, { action: "submit", competitionId: cid, answers: s.questions.map((q) => ({ questionId: q.id, choice: 1 })) });
      }
      await bracketAction(ctx, admin, { action: "close_round", competitionId: cid });
    }
    const comp = fb.read("quizCompetitions/1") as any;
    assert.equal(comp.stage, "completed");
    const paid = (col("quizEntries") as any[]).reduce((t, e) => t + e.prizeKobo, 0);
    assert.ok(paid > 0 && paid <= 400_000);
    assert.equal(paid + comp.adminShareKobo, 400_000);
    assert.ok((col("quizEntries") as any[]).every((e) => e.finalPosition >= 1));
    const winner = (col("quizEntries") as any[]).find((e) => e.finalPosition === 1);
    assert.ok(winner.prizeKobo > 0);
    assert.equal((await readWallet(ctx.fs, winner.userId)).balanceKobo, 1_000_000 - 100_000 + winner.prizeKobo);
  });
  await test("cancel refunds everyone exactly once; delete guards", async () => {
    await quizAction(ctx, admin, { action: "create", title: "Cup 2", description: "", entryFeeNaira: 500, secondsPerRound: 60, advancePerState: 3, groupSize: 10, quarterAdvance: 8, semiAdvance: 4, seeded: true });
    await joinCompetition(ctx, users[0], 2);
    const before = (await readWallet(ctx.fs, 1)).balanceKobo;
    await assert.rejects(quizAction(ctx, admin, { action: "delete", competitionId: 2 }), /enrolled/);
    await quizAction(ctx, admin, { action: "cancel", competitionId: 2 });
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, before + 50_000);
    await assert.rejects(quizAction(ctx, admin, { action: "cancel", competitionId: 2 }), /already finished/);
    assert.equal((await readWallet(ctx.fs, 1)).balanceKobo, before + 50_000);
    await quizAction(ctx, admin, { action: "create", title: "Empty", description: "", entryFeeNaira: 500, secondsPerRound: 60, advancePerState: 3, groupSize: 10, quarterAdvance: 8, semiAdvance: 4, seeded: true });
    await quizAction(ctx, admin, { action: "delete", competitionId: 3 });
    assert.equal(fb.has("quizCompetitions/3"), false);
  });
};
run().then(() => console.log(`\n${passed} passed`)).catch((e) => { console.error(e); process.exit(1); });
