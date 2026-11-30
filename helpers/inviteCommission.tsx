import { sql, type Kysely } from "kysely";
import type { DB } from "./schema";
import { HttpError } from "./HttpError";
import { clampBps, commissionKobo, INVITE_DEFAULT_BPS, INVITE_WINDOW_DAYS, pickTouch, type InviteKind } from "./inviteRules";
import { parseReferralCode } from "./referralCode";
import { publisherName } from "./publicName";

// Backend only. Item invitations and the commissions they earn. Every function takes the database (or a transaction) so it can
// be tested; the endpoints are thin wrappers.
type Db = Kysely<DB>;
export const SETTING_INVITE_BPS = "invite_commission_bps";

export async function getInviteBps(db: Db): Promise<number> {
  const row = await db.selectFrom("appSettings").select("value").where("key", "=", SETTING_INVITE_BPS).executeTakeFirst();
  if (!row) return INVITE_DEFAULT_BPS;
  const n = parseInt(row.value, 10);
  return Number.isFinite(n) ? clampBps(n) : INVITE_DEFAULT_BPS;
}

export type InviteItem = { kind: InviteKind; id: number; title: string; priceKobo: number; creatorId: number; creatorName: string; open: boolean };

// What can be invited to: a published class, a published course, or a quiz competition that is still taking entries.
export async function loadInviteItem(db: Db, kind: InviteKind, id: number): Promise<InviteItem | null> {
  if (kind === "class") {
    const c = await db
      .selectFrom("classrooms")
      .innerJoin("users", "users.id", "classrooms.tutorId")
      .select(["classrooms.id", "classrooms.title", "classrooms.priceKobo", "classrooms.tutorId", "classrooms.status", "classrooms.enrollUntil", "users.displayName", "users.role"])
      .where("classrooms.id", "=", id)
      .executeTakeFirst();
    if (!c) return null;
    const open = c.status === "published" && (!c.enrollUntil || new Date(c.enrollUntil).getTime() > Date.now());
    return { kind, id: c.id, title: c.title, priceKobo: c.priceKobo, creatorId: c.tutorId, creatorName: publisherName(c.role, c.displayName), open };
  }
  if (kind === "course") {
    const c = await db
      .selectFrom("courses")
      .innerJoin("users", "users.id", "courses.creatorId")
      .select(["courses.id", "courses.title", "courses.priceKobo", "courses.creatorId", "courses.status", "users.displayName", "users.role"])
      .where("courses.id", "=", id)
      .executeTakeFirst();
    if (!c) return null;
    return { kind, id: c.id, title: c.title, priceKobo: c.priceKobo, creatorId: c.creatorId, creatorName: publisherName(c.role, c.displayName), open: c.status === "published" };
  }
  const q = await db
    .selectFrom("quizCompetitions")
    .innerJoin("users", "users.id", "quizCompetitions.createdBy")
    .select(["quizCompetitions.id", "quizCompetitions.title", "quizCompetitions.entryFeeKobo", "quizCompetitions.createdBy", "quizCompetitions.stage", "users.displayName", "users.role"])
    .where("quizCompetitions.id", "=", id)
    .executeTakeFirst();
  if (!q) return null;
  return { kind, id: q.id, title: q.title, priceKobo: q.entryFeeKobo, creatorId: q.createdBy, creatorName: publisherName(q.role, q.displayName), open: q.stage === "registration" };
}

async function alreadyIn(db: Db, kind: InviteKind, id: number, userId: number): Promise<boolean> {
  if (kind === "class") return !!(await db.selectFrom("classroomEnrollments").select("id").where("classroomId", "=", id).where("studentId", "=", userId).executeTakeFirst());
  if (kind === "course") return !!(await db.selectFrom("courseEnrollments").select("id").where("courseId", "=", id).where("studentId", "=", userId).executeTakeFirst());
  return !!(await db.selectFrom("quizEntries").select("id").where("competitionId", "=", id).where("userId", "=", userId).executeTakeFirst());
}

// The invitee opened an invitation (they must be signed in). Remember it so a later payment can be matched to it.
export async function recordTouch(db: Db, inviteeId: number, input: { code: string; kind: InviteKind; targetId: number }) {
  const inviterId = parseReferralCode(input.code);
  if (!inviterId) return { recorded: false as const, reason: "That invite link isn't valid." };
  if (inviterId === inviteeId) return { recorded: false as const, reason: "This is your own invite link." };
  const bps = await getInviteBps(db);
  if (bps <= 0) return { recorded: false as const, reason: "Invite commissions are switched off." };
  const inviter = await db.selectFrom("users").select("id").where("id", "=", inviterId).executeTakeFirst();
  if (!inviter) return { recorded: false as const, reason: "That invite link isn't valid." };
  const item = await loadInviteItem(db, input.kind, input.targetId);
  if (!item || !item.open) return { recorded: false as const, reason: "This is no longer open for new members." };
  if (item.creatorId === inviterId) return { recorded: false as const, reason: "The person who runs this can't earn invite commissions on it." };
  if (await alreadyIn(db, input.kind, input.targetId, inviteeId)) return { recorded: false as const, reason: "You have already joined this." };
  const recent = await db
    .selectFrom("inviteTouches")
    .select("id")
    .where("inviteeId", "=", inviteeId)
    .where("inviterId", "=", inviterId)
    .where("kind", "=", input.kind)
    .where("targetId", "=", input.targetId)
    .where("createdAt", ">", new Date(Date.now() - 10 * 60_000))
    .executeTakeFirst();
  if (!recent) {
    await db.insertInto("inviteTouches").values({ inviteeId, inviterId, kind: input.kind, targetId: input.targetId }).execute();
  }
  return { recorded: true as const, title: item.title };
}

export type PaidCommission = { inviterId: number; inviteeName: string; title: string; commissionKobo: number };

// Pays commissions for every paid enrolment of this invitee that followed an invitation. Safe to call as often as you like:
// each enrolment can only ever earn one commission.
export async function settleCommissions(db: Db, inviteeId: number): Promise<PaidCommission[]> {
  const bps = await getInviteBps(db);
  if (bps <= 0) return [];
  const since = new Date(Date.now() - (INVITE_WINDOW_DAYS + 1) * 24 * 3600 * 1000);
  const touches = await db
    .selectFrom("inviteTouches")
    .select(["id", "inviterId", "kind", "targetId", "createdAt"])
    .where("inviteeId", "=", inviteeId)
    .where("createdAt", ">", since)
    .orderBy("id", "desc")
    .limit(300)
    .execute();
  if (touches.length === 0) return [];
  const invitee = await db.selectFrom("users").select("displayName").where("id", "=", inviteeId).executeTakeFirstOrThrow();
  const paid: PaidCommission[] = [];

  const groups = new Map<string, typeof touches>();
  for (const t of touches) {
    const k = `${t.kind}:${t.targetId}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  for (const [, group] of groups) {
    const kind = group[0].kind as InviteKind;
    const targetId = group[0].targetId;
    const item = await loadInviteItem(db, kind, targetId);
    if (!item) continue;
    const enrolments: { ref: number; paidKobo: number; at: Date }[] =
      kind === "class"
        ? (await db.selectFrom("classroomEnrollments").select(["id", "priceKobo", "createdAt"]).where("classroomId", "=", targetId).where("studentId", "=", inviteeId).where("priceKobo", ">", 0).execute()).map((e) => ({ ref: e.id, paidKobo: e.priceKobo, at: e.createdAt }))
        : kind === "course"
          ? (await db.selectFrom("courseEnrollments").select(["id", "priceKobo", "createdAt"]).where("courseId", "=", targetId).where("studentId", "=", inviteeId).where("priceKobo", ">", 0).execute()).map((e) => ({ ref: e.id, paidKobo: e.priceKobo, at: e.createdAt }))
          : (await db.selectFrom("quizEntries").select(["id", "paidKobo", "createdAt"]).where("competitionId", "=", targetId).where("userId", "=", inviteeId).where("paidKobo", ">", 0).execute()).map((e) => ({ ref: e.id, paidKobo: e.paidKobo, at: e.createdAt }));
    if (kind === "quiz") {
      const comp = await db.selectFrom("quizCompetitions").select("stage").where("id", "=", targetId).executeTakeFirst();
      if (!comp || comp.stage === "cancelled") continue;
    }
    for (const e of enrolments) {
      const touch = pickTouch(group, e.at);
      if (!touch) continue;
      // nobody earns on their own purchase, or on something they run themselves
      if (touch.inviterId === inviteeId || touch.inviterId === item.creatorId) continue;
      const amount = commissionKobo(e.paidKobo, bps);
      if (amount <= 0) continue;
      const inserted = await db
        .insertInto("inviteCommissions")
        .values({ inviterId: touch.inviterId, inviteeId, kind, targetId, enrollmentRef: e.ref, title: item.title, paidKobo: e.paidKobo, bps, commissionKobo: amount })
        .onConflict((oc) => oc.columns(["kind", "enrollmentRef"]).doNothing())
        .returning("id")
        .executeTakeFirst();
      if (!inserted) continue;
      await db
        .insertInto("ledgerEntries")
        .values({ userId: touch.inviterId, kind: "referral_reward", amountKobo: amount, note: `Invite commission: ${invitee.displayName} joined ${item.title}`.slice(0, 120) })
        .execute();
      paid.push({ inviterId: touch.inviterId, inviteeName: invitee.displayName, title: item.title, commissionKobo: amount });
    }
  }
  return paid;
}

// If an invitee's payment was refunded (their enrolment no longer exists, or the competition was cancelled), the commission is
// taken back from the inviter. Returns how many were reversed.
export async function reverseStaleCommissions(db: Db, scope: { inviterId?: number; inviteeId?: number }): Promise<number> {
  let q = db
    .selectFrom("inviteCommissions as ic")
    .select(["ic.id", "ic.inviterId", "ic.commissionKobo", "ic.title"])
    .where("ic.status", "=", "paid")
    .where(
      sql<boolean>`(
        (ic.kind = 'class' and not exists (select 1 from classroom_enrollments x where x.id = ic.enrollment_ref))
        or (ic.kind = 'course' and not exists (select 1 from course_enrollments x where x.id = ic.enrollment_ref))
        or (ic.kind = 'quiz' and (
              not exists (select 1 from quiz_entries x where x.id = ic.enrollment_ref)
              or exists (select 1 from quiz_competitions c where c.id = ic.target_id and c.stage = 'cancelled')))
      )`
    );
  if (scope.inviterId) q = q.where("ic.inviterId", "=", scope.inviterId);
  if (scope.inviteeId) q = q.where("ic.inviteeId", "=", scope.inviteeId);
  const stale = await q.limit(200).execute();
  let n = 0;
  for (const c of stale) {
    const done = await db
      .updateTable("inviteCommissions")
      .set({ status: "reversed", reversedAt: new Date() })
      .where("id", "=", c.id)
      .where("status", "=", "paid")
      .returning("id")
      .executeTakeFirst();
    if (!done) continue;
    await db
      .insertInto("ledgerEntries")
      .values({ userId: c.inviterId, kind: "refund_clawback", amountKobo: -c.commissionKobo, note: `Invite commission taken back (refund): ${c.title}`.slice(0, 120) })
      .execute();
    n += 1;
  }
  return n;
}

export async function myInviteEarnings(db: Db, inviterId: number) {
  await reverseStaleCommissions(db, { inviterId });
  const rows = await db
    .selectFrom("inviteCommissions as ic")
    .innerJoin("users as u", "u.id", "ic.inviteeId")
    .select(["ic.id", "ic.kind", "ic.title", "ic.paidKobo", "ic.bps", "ic.commissionKobo", "ic.status", "ic.createdAt", "u.displayName as inviteeName"])
    .where("ic.inviterId", "=", inviterId)
    .orderBy("ic.id", "desc")
    .limit(100)
    .execute();
  const bps = await getInviteBps(db);
  return {
    bps,
    totalKobo: rows.filter((r) => r.status === "paid").reduce((s, r) => s + r.commissionKobo, 0),
    count: rows.filter((r) => r.status === "paid").length,
    items: rows.map((r) => ({
      id: r.id,
      kind: r.kind as InviteKind,
      title: r.title,
      inviteeName: r.inviteeName,
      paidKobo: r.paidKobo,
      percent: r.bps / 100,
      commissionKobo: r.commissionKobo,
      status: r.status as "paid" | "reversed",
      createdAt: new Date(r.createdAt).toISOString(),
    })),
  };
}

export const requireKind = (kind: string): InviteKind => {
  if (kind !== "class" && kind !== "course" && kind !== "quiz") throw new HttpError(400, "Invalid invite link.");
  return kind;
};