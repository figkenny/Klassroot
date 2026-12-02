// Admin → tutors: reminders, sent as "Klassroot", to approved tutors who have not finished onboarding,
// and announcements to verified tutors (the "verified" group).
// Each reminder lands in the tutor's dashboard notifications and, if the admin chooses, in their registered email.
import { accountState } from "../helpers/accountStatus";
import { HttpError } from "../helpers/HttpError";
import { EMAIL_FROM } from "../helpers/passwordReset";
import { TUTOR_FEE_KOBO, tutorStage } from "../helpers/tutorRules";
import { REMINDER_BATCH, REMINDER_GAP_DAYS, REMINDER_STAGES, REMINDER_TEMPLATES, fillReminder, firstName, type ReminderStage } from "../helpers/tutorReminders";
import type { Actor } from "../helpers/Actor";
import { getUsers } from "./aliases";
import { auditWrite } from "./audit";
import type { UserDoc } from "./auth";
import { C } from "./collections";
import type { Ctx } from "./context";
import { sendEmailBatch } from "./email";
import type { WriteOp } from "./firestore";
import { notificationWrite } from "./notify";
import { getTrainingCourseId, type TutorAppDoc } from "./tutorTraining";

const SITE = "https://www.klassroot.com";
const LOG = `${C.appSettings}/tutorReminderLog`;
type App = TutorAppDoc & { lastReminderStage?: string | null; lastReminderAt?: Date | null };
type Person = { userId: number; appPath: string; name: string; email: string; feeKobo: number; due: boolean };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function allDocs<T>(ctx: Ctx, collection: string, where: [string, "==", unknown][], cap = 10_000) {
  const out: { path: string; data: T }[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await ctx.fs.query<T>(collection, { where, limit: 1000, ...(after ? { startAfterPath: after } : {}) });
    out.push(...page);
    if (page.length < 1000 || out.length >= cap) break;
    after = page[page.length - 1].path;
  }
  return out;
}

const linkFor = (stage: ReminderStage, courseId: number | null) =>
  stage === "course" || stage === "exam"
    ? `/dashboard?tab=courses${courseId ? `&course=${courseId}` : ""}`
    : stage === "verified"
      ? "/dashboard?tab=classes&view=teach#tutor-guides"
      : "/dashboard?tab=classes&view=teach";

// Everyone at each reminder stage right now, and whether they can be reminded again yet.
async function audience(ctx: Ctx): Promise<{ courseId: number | null; groups: Record<ReminderStage, Person[]> }> {
  const courseId = await getTrainingCourseId(ctx);
  const [apps, enrolled] = await Promise.all([
    allDocs<App>(ctx, C.tutorApplications, [["status", "==", "approved"]]),
    courseId ? allDocs<{ studentId: number }>(ctx, C.courseEnrollments, [["courseId", "==", courseId]]) : Promise.resolve([]),
  ]);
  const started = new Set(enrolled.map((e) => e.data.studentId));
  const open = apps.filter(({ data: a }) => {
    const s = tutorStage({ status: a.status, grandfathered: a.grandfathered, trainingPassedAt: a.trainingPassedAt, feePaidAt: a.feePaidAt });
    return s === "training" || s === "fee" || s === "active";
  });
  const users = await getUsers(ctx, open.map((a) => a.data.userId));
  const groups = Object.fromEntries(REMINDER_STAGES.map((s) => [s, [] as Person[]])) as Record<ReminderStage, Person[]>;
  const gapMs = REMINDER_GAP_DAYS * 86_400_000;
  for (const { path, data: a } of open) {
    const u = users.get(a.userId) as (UserDoc & { suspendedUntil?: Date | null; removedAt?: Date | null }) | undefined;
    if (!u || u.role === "admin" || accountState({ suspendedUntil: u.suspendedUntil ?? null, removedAt: u.removedAt ?? null }) !== "active") continue;
    const feeKobo = a.feeOverrideKobo ?? TUTOR_FEE_KOBO;
    const verified = tutorStage({ status: a.status, grandfathered: a.grandfathered, trainingPassedAt: a.trainingPassedAt, feePaidAt: a.feePaidAt }) === "active";
    const stage: ReminderStage = verified ? "verified" : !a.trainingPassedAt ? (started.has(a.userId) ? "exam" : "course") : feeKobo === 0 ? "letter_waived" : "letter_fee";
    const recent = a.lastReminderStage === stage && a.lastReminderAt && Date.now() - new Date(a.lastReminderAt).getTime() < gapMs;
    groups[stage].push({ userId: a.userId, appPath: path, name: u.displayName, email: u.email, feeKobo, due: !recent });
  }
  return { courseId, groups };
}

export async function reminderOverview(ctx: Ctx) {
  const [{ groups }, log] = await Promise.all([audience(ctx), ctx.fs.get<Record<string, { at: Date; count: number }>>(LOG)]);
  return {
    gapDays: REMINDER_GAP_DAYS,
    batch: REMINDER_BATCH,
    stages: REMINDER_STAGES.map((s) => ({
      stage: s,
      total: groups[s].length,
      due: groups[s].filter((p) => p.due).length,
      names: groups[s].slice(0, 6).map((p) => p.name),
      lastSentAt: log?.data[s]?.at ? new Date(log.data[s].at).toISOString() : null,
      lastSentCount: log?.data[s]?.count ?? 0,
    })),
  };
}

function compose(stage: ReminderStage, title: string, body: string, p: { name: string; feeKobo: number }, link: string) {
  const v = { name: firstName(p.name), feeKobo: p.feeKobo };
  const t = fillReminder(title, v), b = fillReminder(body, v);
  const button = REMINDER_TEMPLATES[stage].button;
  const url = `${SITE}${link}`;
  const paras = b.split(/\n{2,}/).map((x) => `<p style="margin:0 0 14px;line-height:1.55">${esc(x).replace(/\n/g, "<br>")}</p>`).join("");
  const html =
    `<div style="font-family:Arial,sans-serif;max-width:540px;color:#1f2937">` +
    `<p style="margin:0 0 14px">Hi ${esc(v.name)},</p>${paras}` +
    `<p style="margin:22px 0"><a href="${url}" style="background:#1e3a8a;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block;font-weight:bold">${esc(button)}</a></p>` +
    `<p style="margin:0 0 4px">Warm regards,<br><b>The Klassroot Team</b></p>` +
    `<p style="margin:24px 0 0;font-size:12px;color:#6b7280">You are receiving this because you applied to teach on Klassroot.</p></div>`;
  const text = `Hi ${v.name},\n\n${b}\n\n${button}: ${url}\n\nWarm regards,\nThe Klassroot Team\n\nYou are receiving this because you applied to teach on Klassroot.`;
  return { title: t, body: b, html, text };
}

export async function sendReminder(ctx: Ctx, actor: Actor, input: { stage: ReminderStage; title: string; body: string; email: boolean; test: boolean }) {
  const { courseId, groups } = await audience(ctx);
  const link = linkFor(input.stage, courseId);

  // a test goes only to the admin who pressed it, filled in with their own name
  if (input.test) {
    const me = compose(input.stage, input.title, input.body, { name: actor.displayName ?? "Admin", feeKobo: TUTOR_FEE_KOBO }, link);
    await ctx.fs.commit([notificationWrite(actor.id, { type: "tutor_reminder", title: `[Test] ${me.title}`, body: me.body, link })]);
    const mail = input.email && actor.email ? await sendEmailBatch(ctx, [{ from: EMAIL_FROM, to: actor.email, subject: `[Test] ${me.title}`, html: me.html, text: me.text }]) : { sent: 0, failed: 0 };
    if (mail.error) console.error("tutor reminder test email failed", mail.error);
    return { sent: 1, emailed: mail.sent, emailFailed: mail.failed, remaining: 0, test: true };
  }

  const due = groups[input.stage].filter((p) => p.due);
  if (!due.length) throw new HttpError(400, `Everyone at this stage was already reminded in the last ${REMINDER_GAP_DAYS} days. Try again later.`);
  const batch = due.slice(0, REMINDER_BATCH);
  const now = new Date();
  const ops: WriteOp[] = [];
  const mails: { from: string; to: string; subject: string; html: string; text: string }[] = [];
  for (const p of batch) {
    const m = compose(input.stage, input.title, input.body, p, link);
    ops.push(notificationWrite(p.userId, { type: "tutor_reminder", title: m.title, body: m.body, link }, now));
    ops.push({ type: "update", path: p.appPath, data: { lastReminderStage: input.stage, lastReminderAt: now } });
    if (input.email && p.email && !p.email.endsWith(".local")) mails.push({ from: EMAIL_FROM, to: p.email, subject: m.title, html: m.html, text: m.text });
  }
  for (let i = 0; i < ops.length; i += 400) await ctx.fs.commit(ops.slice(i, i + 400));
  const mail = await sendEmailBatch(ctx, mails);
  if (mail.error) console.error("tutor reminder emails failed", mail.error);
  await ctx.fs.commit([
    { type: "set", path: LOG, data: { ...((await ctx.fs.get<Record<string, unknown>>(LOG))?.data ?? {}), [input.stage]: { at: now, count: batch.length } } },
    auditWrite({ actorId: actor.id, action: "tutor.reminder_sent", targetType: "tutor_reminder", targetId: input.stage, detail: `${batch.length} tutors, ${mail.sent} emails${mail.failed ? `, ${mail.failed} emails failed` : ""}` }),
  ]);
  return { sent: batch.length, emailed: mail.sent, emailFailed: mail.failed, remaining: due.length - batch.length, test: false };
}
