// Sponsored quizzes: a member funds the prizes from their wallet, students enter free, and Klassroot keeps 25% of the fund (the rest
// goes to the winners when the final is closed, see adminQuizRun.ts). The money is held when the request is made; an admin then
// approves it (the quiz goes live) or rejects it (the money goes straight back).
import { HttpError } from "../helpers/HttpError";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { InsufficientFundsError, applyLedger } from "./money";
import { notifyAdmins, notify } from "./notify";
import { getInfo, publicUrl, uploadSlot } from "./storage";
import type { Tx } from "./firestore";

type Actor = { id: number; role?: string };
type Sponsorship = { id: number; sponsorId: number; sponsorName: string; title: string; description: string; amountKobo: number; logoUrl: string | null; status: "pending" | "approved" | "rejected"; adminNote: string | null; competitionId: number | null; createdAt: Date; decidedAt: Date | null };
const MAX_LOGO_BYTES = 1024 * 1024;
const LINK = "/quiz";

// A logo the sponsor uploaded: it must be in their own folder and really be in storage. Returns its public address.
async function resolveLogo(ctx: Ctx, userId: number, logoKey: string | undefined | null): Promise<string | null> {
  if (!logoKey) return null;
  if (!logoKey.startsWith(`sponsors/${userId}/`) || logoKey.includes("..")) throw new HttpError(403, "Invalid picture");
  const info = await getInfo(ctx, { visibility: "public", filename: logoKey });
  if (!info.exists) throw new HttpError(400, "The picture didn't finish uploading. Please try again.");
  if (info.sizeBytes > MAX_LOGO_BYTES) throw new HttpError(400, "That picture is too large.");
  return publicUrl(logoKey);
}

export async function sponsorLogoSlot(ctx: Ctx, actor: Actor, sizeBytes: number) {
  const photoKey = `sponsors/${actor.id}/${crypto.randomUUID()}.jpg`;
  const res = await uploadSlot(ctx, { visibility: "public", filename: photoKey, contentType: "image/jpeg", sizeBytes });
  if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
  return { presignedUrl: res.presignedUrl, headers: res.headers, photoKey };
}

// Takes the sponsor's money out of their wallet.
async function hold(tx: Tx, sponsorId: number, amountKobo: number, title: string, onceId: string) {
  try {
    await applyLedger(tx, [{ userId: sponsorId, kind: "quiz_entry", amountKobo: -amountKobo, note: `Sponsor fund: ${title}`.slice(0, 120), onceId }]);
  } catch (e) {
    if (e instanceof InsufficientFundsError) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
    throw e;
  }
}

// The live competition. Entry is free; totalCollectedKobo holds the fund, so the normal payout pays 75% of it to the winners.
async function createCompetition(tx: Tx, p: { sponsorId: number; sponsorName: string; title: string; description: string; amountKobo: number; createdBy: number; logoUrl: string | null }) {
  const id = await nextNumericId(tx, "quizCompetitions");
  tx.write({ type: "set", path: `${C.quizCompetitions}/${id}`, mustNotExist: true, data: {
    id, title: p.title, description: p.description, entryFeeKobo: 0, secondsPerRound: 300, advancePerState: 3, groupSize: 10, quarterAdvance: 10, semiAdvance: 4, seeded: true, createdBy: p.createdBy, createdAt: new Date(),
    stage: "registration", roundOpen: false, format: "knockout", sponsored: true, sponsorId: p.sponsorId, sponsorName: p.sponsorName, sponsorLogoUrl: p.logoUrl, sponsorFundKobo: p.amountKobo,
    enrolmentClosedAt: null, enrolmentCount: null, totalCollectedKobo: p.amountKobo, prizePoolKobo: 0, adminShareKobo: 0, completedAt: null,
  } });
  return id;
}

export async function sponsorRequest(ctx: Ctx, actor: Actor, input: { sponsorName: string; title: string; description: string; amountNaira: number; logoKey?: string }) {
  if (actor.role === "admin") throw new HttpError(400, "Admins create sponsored quizzes from the Quiz Arena admin tools.");
  const logoUrl = await resolveLogo(ctx, actor.id, input.logoKey);
  const amountKobo = input.amountNaira * 100;
  await ctx.fs.transaction(async (tx) => {
    const open = await tx.query(C.quizSponsorships, { where: [["sponsorId", "==", actor.id], ["status", "==", "pending"]], limit: 5 });
    if (open.length >= 3) throw new HttpError(429, "You already have 3 sponsorships waiting for approval. Please wait for a decision.");
    const id = await nextNumericId(tx, "quizSponsorships");
    await hold(tx, actor.id, amountKobo, input.title, `sponsorhold_${id}`);
    tx.write({ type: "set", path: `${C.quizSponsorships}/${id}`, mustNotExist: true, data: { id, sponsorId: actor.id, sponsorName: input.sponsorName, title: input.title, description: input.description, amountKobo, logoUrl, status: "pending", adminNote: null, competitionId: null, createdAt: new Date(), decidedAt: null } satisfies Sponsorship });
    tx.write(auditWrite({ actorId: actor.id, action: "sponsor_request", targetType: "sponsorship", targetId: id, detail: `${input.amountNaira} naira` }));
  });
  await notifyAdmins(ctx, { type: "quiz", title: "New sponsored quiz request", body: `${input.sponsorName} wants to sponsor "${input.title}".`, link: LINK });
  return { ok: true as const, message: "Thank you! Your sponsorship is funded and waiting for admin approval. If it isn't approved, your money is returned to your wallet." };
}

export async function mySponsorships(ctx: Ctx, actor: Actor) {
  const rows = (await ctx.fs.query<Sponsorship>(C.quizSponsorships, { where: [["sponsorId", "==", actor.id]], limit: 500 })).map((d) => d.data).sort((a, b) => b.id - a.id).slice(0, 30);
  return { items: rows.map((r) => ({ id: r.id, sponsorName: r.sponsorName, title: r.title, amountKobo: r.amountKobo, status: r.status, adminNote: r.adminNote, competitionId: r.competitionId, createdAt: new Date(r.createdAt).toISOString() })) };
}

export async function adminSponsorships(ctx: Ctx) {
  const rows = (await ctx.fs.query<Sponsorship>(C.quizSponsorships, { limit: 5000 })).map((d) => d.data).sort((a, b) => b.id - a.id).slice(0, 100);
  const people = new Map<number, { displayName?: string; email?: string }>();
  await Promise.all(Array.from(new Set(rows.map((r) => r.sponsorId))).map(async (id) => { const u = await ctx.fs.get<{ displayName?: string; email?: string }>(`${C.users}/${id}`); if (u) people.set(id, u.data); }));
  const items = rows.map((r) => ({
    id: r.id, sponsorName: r.sponsorName, memberName: people.get(r.sponsorId)?.displayName ?? "", memberEmail: people.get(r.sponsorId)?.email ?? "", title: r.title, description: r.description, amountKobo: r.amountKobo,
    status: r.status, adminNote: r.adminNote, competitionId: r.competitionId, logoUrl: r.logoUrl, createdAt: new Date(r.createdAt).toISOString(),
  })).sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));
  return { items };
}

export type SponsorDecision =
  | { action: "approve"; sponsorshipId: number; sponsorName?: string; title?: string }
  | { action: "reject"; sponsorshipId: number; note: string }
  | { action: "create"; sponsorEmail: string; sponsorName: string; title: string; description: string; amountNaira: number; logoKey?: string };

export async function sponsorDecide(ctx: Ctx, actor: Actor, input: SponsorDecision) {
  const notices: { userId: number; title: string; body: string }[] = [];
  let message: string;
  if (input.action === "create") {
    const found = (await ctx.fs.query<{ id: number; role: string }>(C.users, { where: [["emailLower", "==", input.sponsorEmail.toLowerCase()]], limit: 1 }))[0]?.data;
    if (!found) throw new HttpError(404, "No member has that email address.");
    if (found.role === "admin") throw new HttpError(400, "A sponsor must be a regular member, not an admin.");
    const amountKobo = input.amountNaira * 100;
    const logoUrl = await resolveLogo(ctx, actor.id, input.logoKey);
    await ctx.fs.transaction(async (tx) => {
      const sid = await nextNumericId(tx, "quizSponsorships");
      await hold(tx, found.id, amountKobo, input.title, `sponsorhold_${sid}`);
      const competitionId = await createCompetition(tx, { sponsorId: found.id, sponsorName: input.sponsorName, title: input.title, description: input.description, amountKobo, createdBy: actor.id, logoUrl });
      tx.write({ type: "set", path: `${C.quizSponsorships}/${sid}`, mustNotExist: true, data: { id: sid, sponsorId: found.id, sponsorName: input.sponsorName, title: input.title, description: input.description, amountKobo, logoUrl, status: "approved", adminNote: null, competitionId, createdAt: new Date(), decidedAt: new Date() } satisfies Sponsorship });
      tx.write(auditWrite({ actorId: actor.id, action: "sponsor_create", targetType: "quiz", targetId: competitionId, detail: `sponsorship ${sid}, ${input.amountNaira} naira` }));
    });
    notices.push({ userId: found.id, title: "Your sponsored quiz is live", body: `${input.title} is now open to students, free of charge.` });
    message = `Sponsored quiz created. ${input.sponsorName} is shown under the topic, entry is free, and 75% of the fund goes to the winners. Now add its questions and run it like any other competition.`;
  } else {
    const path = `${C.quizSponsorships}/${input.sponsorshipId}`;
    message = await ctx.fs.transaction(async (tx) => {
      const s = (await tx.get<Sponsorship>(path))?.data;
      if (!s) throw new HttpError(404, "Sponsorship not found.");
      if (s.status !== "pending") throw new HttpError(400, "This request has already been decided.");
      if (input.action === "reject") {
        await applyLedger(tx, [{ userId: s.sponsorId, kind: "refund", amountKobo: s.amountKobo, note: `Sponsor fund returned: ${s.title}`.slice(0, 120), onceId: `sponsorrefund_${s.id}` }]);
        tx.write({ type: "update", path, data: { status: "rejected", adminNote: input.note || null, decidedAt: new Date() } });
        tx.write(auditWrite({ actorId: actor.id, action: "sponsor_reject", targetType: "sponsorship", targetId: s.id, detail: `${s.title} (${s.amountKobo} kobo returned)${input.note ? `: ${input.note}` : ""}`.slice(0, 300) }));
        notices.push({ userId: s.sponsorId, title: "Sponsorship not approved", body: `"${s.title}" was not approved and your money was returned to your wallet.${input.note ? ` Note: ${input.note}` : ""}` });
        return "Request rejected and the sponsor's money was returned.";
      }
      const sponsorName = input.sponsorName ?? s.sponsorName, title = input.title ?? s.title;
      const competitionId = await createCompetition(tx, { sponsorId: s.sponsorId, sponsorName, title, description: s.description, amountKobo: s.amountKobo, createdBy: actor.id, logoUrl: s.logoUrl });
      tx.write({ type: "update", path, data: { status: "approved", competitionId, sponsorName, title, decidedAt: new Date() } });
      tx.write(auditWrite({ actorId: actor.id, action: "sponsor_approve", targetType: "quiz", targetId: competitionId, detail: `sponsorship ${s.id}` }));
      notices.push({ userId: s.sponsorId, title: "Your sponsored quiz is live", body: `${title} is now open to students, free of charge.` });
      return "Approved. The sponsored quiz is live. Add its questions and run it like any other competition.";
    });
  }
  await Promise.all(notices.map((n) => notify(ctx, n.userId, { type: "quiz", title: n.title, body: n.body, link: LINK })));
  return { ok: true as const, message };
}
