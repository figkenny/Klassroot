// Admin: tutor applications (review, fee, grant/remove) and the list of members recruited by other members.
import { accountState } from "../helpers/accountStatus";
import { HttpError } from "../helpers/HttpError";
import { tutorStage } from "../helpers/tutorRules";
import { getUsers } from "./aliases";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { notify } from "./notify";
import { signedPrivateUrl } from "./storage";
import type { UserDoc } from "./auth";

type Actor = { id: number };
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
type App = {
  id: number; userId: number; headline: string; bio: string; subjects: string; experienceYears: number; qualifications: string | null; cvKey: string | null; cvName: string | null;
  status: string; adminNote: string | null; createdAt: Date; aiDecision: string | null; aiNote: string | null; aiReviewedAt: Date | null;
  grandfathered: boolean; trainingPassedAt: Date | null; feePaidAt: Date | null; feeOverrideKobo: number | null; reviewedBy?: number | null;
};
const appPath = (userId: number) => `${C.tutorApplications}/${userId}`;
const byId = async (ctx: Ctx, id: number) => {
  const found = (await ctx.fs.query<App>(C.tutorApplications, { where: [["id", "==", id]], limit: 1 }))[0];
  if (!found) throw new HttpError(404, "Application not found");
  return found;
};

export async function adminTutors(ctx: Ctx) {
  // waiting applications come first, then the newest others (100 in all)
  const [pending, recent] = await Promise.all([
    ctx.fs.query<App>(C.tutorApplications, { where: [["status", "==", "pending"]], orderBy: [["id", "desc"]], limit: 100 }),
    ctx.fs.query<App>(C.tutorApplications, { orderBy: [["id", "desc"]], limit: 100 }),
  ]);
  const seen = new Set(pending.map((p) => p.data.id));
  const rows = [...pending, ...recent.filter((r) => !seen.has(r.data.id))].slice(0, 100);
  const users = await getUsers(ctx, rows.map((r) => r.data.userId));
  const items = await Promise.all(rows.map(async ({ data: a }) => {
    const u = users.get(a.userId) as (UserDoc & { suspendedUntil?: Date | null; removedAt?: Date | null }) | undefined;
    const restriction = { suspendedUntil: u?.suspendedUntil ?? null, removedAt: u?.removedAt ?? null };
    return {
      id: a.id, userId: a.userId, userName: u?.displayName ?? "Member", userEmail: u?.email ?? "", headline: a.headline, bio: a.bio, subjects: a.subjects, experienceYears: a.experienceYears,
      feeOverrideKobo: a.feeOverrideKobo ?? null, accountState: accountState(restriction), suspendedUntil: iso(restriction.suspendedUntil),
      tentative: a.status === "approved" && a.reviewedBy == null && !a.grandfathered && !a.trainingPassedAt,
      stage: tutorStage({ status: a.status, grandfathered: a.grandfathered, trainingPassedAt: a.trainingPassedAt, feePaidAt: a.feePaidAt }),
      grandfathered: a.grandfathered, trainingPassedAt: iso(a.trainingPassedAt), feePaidAt: iso(a.feePaidAt),
      reviewedByAssistant: a.aiReviewedAt != null, assistantDecision: a.aiDecision ?? null, assistantNote: a.aiNote ?? null,
      qualifications: a.qualifications ?? "", cvName: a.cvKey ? a.cvName ?? "CV" : "", cvUrl: a.cvKey && a.cvKey !== "admin-granted" ? await signedPrivateUrl(ctx, a.cvKey, 3600) : null,
      status: a.status === "approved" || a.status === "rejected" ? a.status : ("pending" as const), adminNote: a.adminNote ?? null, createdAt: iso(a.createdAt) as string,
    };
  }));
  return { items };
}

export async function decideTutor(ctx: Ctx, actor: Actor, input: { id: number; approve: boolean; note: string }) {
  const found = await byId(ctx, input.id);
  let confirmed = false;
  const userId = await ctx.fs.transaction(async (tx) => {
    const a = await tx.get<App>(found.path);
    if (!a) throw new HttpError(404, "Application not found");
    // an approval by the Tutor Assistant (or made on an admin's behalf) is tentative until the tutor has passed the exam: an admin can confirm or revoke it
    const tentative = a.data.status === "approved" && a.data.reviewedBy == null && !a.data.grandfathered && !a.data.trainingPassedAt;
    confirmed = tentative && input.approve;
    if (a.data.status !== "pending" && !tentative) throw new HttpError(409, "This application was already decided");
    tx.write({ type: "update", path: a.path, data: { status: input.approve ? "approved" : "rejected", adminNote: input.note || null, reviewedBy: actor.id, reviewedAt: new Date() } });
    tx.write(auditWrite({ actorId: actor.id, action: input.approve ? "tutor.approved" : "tutor.rejected", targetType: "tutor_application", targetId: a.data.id, detail: `user ${a.data.userId}${input.note ? `: ${input.note}` : ""}` }));
    return a.data.userId;
  });
  if (confirmed) return { ok: true as const }; // already told they were approved
  await notify(ctx, userId, {
    type: "tutor_decision",
    title: input.approve ? "You're approved to teach" : "Tutor application not approved",
    body: input.approve ? "Congratulations! Next, take the free Introduction to Desktop Publishing course and pass its exam. Open the Classes tab, then Teach, to begin." : `Your application was not approved. ${input.note}`,
    link: "/dashboard",
  });
  return { ok: true as const };
}

export async function setTutorFee(ctx: Ctx, actor: Actor, input: { id: number; feeKobo: number | null }) {
  const a = (await byId(ctx, input.id)).data;
  if (a.grandfathered) throw new HttpError(409, "This tutor is already fully active. No fee is due.");
  if (a.feePaidAt) throw new HttpError(409, "The fee has already been settled.");
  await ctx.fs.commit([
    { type: "update", path: appPath(a.userId), data: { feeOverrideKobo: input.feeKobo } },
    auditWrite({ actorId: actor.id, action: "tutor.fee_set", targetType: "tutor_application", targetId: a.id, detail: input.feeKobo === null ? "standard fee" : `${input.feeKobo} kobo` }),
  ]);
  if (a.trainingPassedAt) {
    await notify(ctx, a.userId, {
      type: "tutor_decision",
      title: input.feeKobo === 0 ? "Your platform fee is waived" : "Your platform fee was updated",
      body: input.feeKobo === 0 ? "Open Classes, then Teach, to get your appointment letter and start teaching. There is nothing to pay." : "Open Classes, then Teach, to see your platform fee and get your appointment letter.",
      link: "/dashboard",
    });
  }
  return { ok: true as const };
}

export async function grantTutor(ctx: Ctx, actor: Actor, input: { email: string; action: "grant" | "remove" }) {
  const u = (await ctx.fs.query<UserDoc>(C.users, { where: [["emailLower", "==", input.email.trim().toLowerCase()]], limit: 1 }))[0]?.data;
  if (!u) throw new HttpError(404, "No member has that email address.");
  if (u.role === "admin") throw new HttpError(400, "Admin accounts do not need tutor status.");
  await ctx.fs.transaction(async (tx) => {
    const existing = await tx.get<App>(appPath(u.id));
    const now = new Date();
    if (input.action === "grant") {
      if (existing) tx.write({ type: "update", path: existing.path, data: { status: "approved", grandfathered: true, reviewedBy: actor.id, reviewedAt: now, adminNote: "Made a tutor by an admin" } });
      else {
        const id = await nextNumericId(tx, "tutorApplications");
        tx.write({ type: "set", path: appPath(u.id), mustNotExist: true, data: {
          id, userId: u.id, headline: "Tutor added by Klassroot", bio: "Made a tutor directly by a Klassroot admin.", subjects: "General", experienceYears: 0, qualifications: null,
          cvKey: "admin-granted", cvName: "Added by admin", status: "approved", grandfathered: true, reviewedBy: actor.id, reviewedAt: now, adminNote: "Made a tutor by an admin",
          aiDecision: null, aiNote: null, aiReviewedAt: null, reviewDueAt: null, previouslyRejected: false, trainingPassedAt: null, feePaidAt: null, feeOverrideKobo: null, feeKobo: null,
          appointmentCode: null, trainingCertificateCode: null, appointmentIssuedAt: null, createdAt: now, updatedAt: now,
        } });
      }
    } else {
      if (!existing) throw new HttpError(404, "This member is not a tutor.");
      tx.write({ type: "update", path: existing.path, data: { status: "rejected", grandfathered: false, reviewedBy: actor.id, reviewedAt: now, adminNote: "Tutor status removed by an admin" } });
    }
    tx.write(auditWrite({ actorId: actor.id, action: input.action === "grant" ? "tutor.granted" : "tutor.removed", targetType: "user", targetId: u.id, detail: input.email }));
  });
  if (input.action === "grant") {
    await notify(ctx, u.id, { type: "tutor_decision", title: "You are now a Klassroot tutor", body: "You can open paid classes and publish courses. Click Teach on your dashboard to get started.", link: "/dashboard" });
  }
  return { ok: true as const, name: u.displayName };
}

type RefDoc = { referrerId: number; referredId: number; createdAt: Date };
type Commission = { tutorId: number; commissionKobo: number; status: string };

// Everyone who signed up through a member's invite link and how far each has got on the tutor path.
export async function tutorRecruits(ctx: Ctx, filter: "applied" | "all" = "applied") {
  const [refs, apps, paid] = await Promise.all([
    ctx.fs.query<RefDoc>(C.referrals, { orderBy: [["createdAt", "desc"]], limit: 5000 }),
    ctx.fs.query<App>(C.tutorApplications, { limit: 5000 }),
    ctx.fs.query<Commission>(C.recruitCommissions, { where: [["status", "==", "paid"]], limit: 5000 }),
  ]);
  const appBy = new Map(apps.map((a) => [a.data.userId, a.data]));
  const commission = new Map<number, number>();
  for (const c of paid) commission.set(c.data.tutorId, (commission.get(c.data.tutorId) ?? 0) + c.data.commissionKobo);
  const stageOf = (a: App | undefined) => tutorStage(a ? { status: a.status, grandfathered: a.grandfathered ?? false, trainingPassedAt: a.trainingPassedAt ?? null, feePaidAt: a.feePaidAt ?? null } : null);
  const counts = { signedUp: refs.length, applied: 0, assistantApproved: 0, training: 0, feeDue: 0, active: 0, rejected: 0 };
  for (const r of refs) {
    const a = appBy.get(r.data.referredId); const stage = stageOf(a);
    if (a) counts.applied++;
    if (a?.aiDecision === "approved") counts.assistantApproved++;
    if (stage === "training") counts.training++;
    if (stage === "fee") counts.feeDue++;
    if (stage === "active") counts.active++;
    if (stage === "rejected") counts.rejected++;
  }
  const shown = refs.filter((r) => filter === "all" || appBy.has(r.data.referredId)).slice(0, 500);
  const users = await getUsers(ctx, shown.flatMap((r) => [r.data.referredId, r.data.referrerId]));
  const rows = shown.map(({ data: r }) => {
    const a = appBy.get(r.referredId);
    const u = users.get(r.referredId), rec = users.get(r.referrerId);
    return {
      userId: r.referredId, name: u?.displayName ?? "Member", email: u?.email ?? "", joinedAt: iso(r.createdAt) as string, recruiterName: rec?.displayName ?? "Member", recruiterEmail: rec?.email ?? "",
      stage: stageOf(a), appliedAt: iso(a?.createdAt), status: a?.status ?? null,
      assistant: !a ? null : a.aiDecision === "approved" ? ("approved" as const) : a.aiReviewedAt ? ("passed_to_admin" as const) : ("waiting" as const),
      assistantNote: a?.aiNote ?? null, trainingPassedAt: iso(a?.trainingPassedAt), feePaidAt: iso(a?.feePaidAt), commissionKobo: commission.get(r.referredId) ?? 0,
    };
  });
  return { rows, counts, commissionKobo: rows.reduce((s, r) => s + r.commissionKobo, 0) };
}
