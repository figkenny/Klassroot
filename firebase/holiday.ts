// Holiday coaching for children. Only the Klassroot admin posts programmes and sets their prices.
// Parents (no account needed) sign a child up and pay with Paystack; after paying they open a Klassroot account and the child is
// added to the programme's class channel (a classroom with status "holiday", run by the admin).
// Documents: holidayPrograms/{id} and holidayRegistrations/{reference}.
import { EMAIL_FROM } from "../helpers/passwordReset";
import { HttpError } from "../helpers/HttpError";
import { auditWrite } from "./audit";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { sendEmail } from "./email";
import { notificationWrite } from "./notify";
import { isPaystackConfigured, paystack, type PaystackTransaction } from "./paystack";

const SITE = "https://www.klassroot.com";
const REF_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PENDING_HOLD_MS = 30 * 60_000;

export type ProgramDoc = {
  id: number; title: string; description: string; ageMin: number; ageMax: number; mode: "in_person" | "online"; venue: string; startDate: Date; endDate: Date; schedule: string;
  priceKobo: number; seats: number; whatsappLink: string | null; classLink: string | null; active: boolean; classroomId: number | null; createdAt: Date;
};
export type RegDoc = {
  id: number; programId: number; reference: string; parentName: string; parentEmail: string; parentPhone: string; childName: string; childAge: number; notes: string | null;
  amountKobo: number; status: "pending" | "paid"; paidAt: Date | null; providerTxId: string | null; remindedAt: Date | null; createdAt: Date; userId: number | null;
};
const progPath = (id: number) => `${C.holidayPrograms}/${id}`;
const regPath = (ref: string) => `${C.holidayRegistrations}/${ref}`;
const randomRef = (prefix: string, n: number) => {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return prefix + Array.from(b, (x) => REF_CHARS[x % REF_CHARS.length]).join("");
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const day = (d: Date) => d.toLocaleDateString("en-NG", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;
const dayStart = (s: string) => new Date(`${s}T00:00:00Z`);
export const holidayChannelUrl = (reference: string) => `${SITE}/holiday/done?reference=${encodeURIComponent(reference)}`;

// ── public ─────────────────────────────────────────────────────────────────
async function takenBySeats(ctx: Ctx) {
  const [paid, pending] = await Promise.all([
    ctx.fs.query<RegDoc>(C.holidayRegistrations, { where: [["status", "==", "paid"]], limit: 2000 }),
    ctx.fs.query<RegDoc>(C.holidayRegistrations, { where: [["status", "==", "pending"]], limit: 500 }),
  ]);
  const taken = new Map<number, number>();
  const cutoff = Date.now() - PENDING_HOLD_MS;
  for (const r of paid) taken.set(r.data.programId, (taken.get(r.data.programId) ?? 0) + 1);
  for (const r of pending) if (r.data.createdAt.getTime() >= cutoff) taken.set(r.data.programId, (taken.get(r.data.programId) ?? 0) + 1);
  return taken;
}

export async function publicPrograms(ctx: Ctx) {
  const [rows, taken] = await Promise.all([ctx.fs.query<ProgramDoc>(C.holidayPrograms, { where: [["active", "==", true]], limit: 100 }), takenBySeats(ctx)]);
  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const programs = rows.map((r) => r.data).filter((p) => p.endDate >= today).sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
    .map((p) => ({ id: p.id, title: p.title, description: p.description, ageMin: p.ageMin, ageMax: p.ageMax, mode: p.mode, venue: p.venue, startDate: p.startDate, endDate: p.endDate, schedule: p.schedule, priceKobo: p.priceKobo, seats: p.seats, seatsLeft: Math.max(0, p.seats - (taken.get(p.id) ?? 0)), tutorName: null }));
  return { programs, paymentsOn: isPaystackConfigured(ctx) };
}

type RegisterInput = { programId: number; parentName: string; parentEmail: string; parentPhone: string; childName: string; childAge: number; notes?: string };
export async function registerChild(ctx: Ctx, input: RegisterInput, origin: string) {
  const prog = (await ctx.fs.get<ProgramDoc>(progPath(input.programId)))?.data;
  if (!prog || !prog.active || prog.endDate < new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z")) throw new HttpError(404, "This class is not open for sign-up.");
  if (input.childAge < prog.ageMin - 1 || input.childAge > prog.ageMax + 1) throw new HttpError(400, `This class is for ages ${prog.ageMin} to ${prog.ageMax}.`);
  if (prog.priceKobo < 5000) throw new HttpError(400, "This class cannot be paid for online. Please contact Klassroot.");
  const phone = input.parentPhone.replace(/[^\d+]/g, "");
  const recent = await ctx.fs.query<RegDoc>(C.holidayRegistrations, { where: [["parentPhone", "==", phone], ["status", "==", "pending"]], limit: 20 });
  if (recent.filter((r) => r.data.createdAt.getTime() > Date.now() - 3600_000).length >= 5) throw new HttpError(429, "Too many unfinished sign-ups from this number. Please try again in an hour.");
  const taken = (await takenBySeats(ctx)).get(prog.id) ?? 0;
  if (taken >= prog.seats) throw new HttpError(409, "Sorry, this class is full.");

  const reference = randomRef("HOL-", 12);
  await ctx.fs.transaction(async (tx) => {
    const id = await nextNumericId(tx, "holidayRegistrations");
    tx.write({ type: "set", path: regPath(reference), mustNotExist: true, data: { id, programId: prog.id, reference, parentName: input.parentName, parentEmail: input.parentEmail.toLowerCase(), parentPhone: phone, childName: input.childName, childAge: input.childAge, notes: input.notes ?? null, amountKobo: prog.priceKobo, status: "pending", paidAt: null, providerTxId: null, remindedAt: null, createdAt: new Date(), userId: null } satisfies RegDoc });
  });
  try {
    const res = await paystack<{ authorization_url: string }>(ctx, "/transaction/initialize", {
      method: "POST",
      body: { email: input.parentEmail, amount: prog.priceKobo, currency: "NGN", reference, callback_url: `${origin}/holiday/done`, metadata: { app: "Klassroot", purpose: `Holiday class: ${prog.title}`, child: input.childName } },
    });
    if (!res.data?.authorization_url) throw new HttpError(502, "Could not start the payment. Please try again.");
    return { link: res.data.authorization_url, reference };
  } catch (e) {
    await ctx.fs.delete(regPath(reference)).catch(() => undefined); // nothing was charged
    throw e;
  }
}

// The ONLY way a sign-up becomes paid: ask Paystack directly and check the amount. Safe to call many times (webhook + return page).
export async function confirmHolidayPayment(ctx: Ctx, reference: string): Promise<"paid" | "pending" | "unknown"> {
  const reg = await ctx.fs.get<RegDoc>(regPath(reference));
  if (!reg) return "unknown";
  if (reg.data.status === "paid") return "paid";
  let tx: PaystackTransaction | null = null;
  try {
    tx = (await paystack<PaystackTransaction>(ctx, `/transaction/verify/${encodeURIComponent(reference)}`)).data;
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 404) console.error("holiday verify failed", e);
    return "pending";
  }
  if (!tx || tx.status !== "success") return "pending";
  if (tx.reference !== reference || tx.currency !== "NGN" || Number(tx.amount) < reg.data.amountKobo) {
    console.error("holiday verification mismatch", { reference, status: tx.status, currency: tx.currency, amount: tx.amount });
    return "pending";
  }
  const paidTx = tx;
  let first = false;
  await ctx.fs.transaction(async (t) => {
    const cur = await t.get<RegDoc>(regPath(reference));
    if (!cur || cur.data.status === "paid") return;
    first = true;
    t.write({ type: "update", path: regPath(reference), data: { status: "paid", paidAt: new Date(), providerTxId: String(paidTx.id) } });
    t.write(auditWrite({ actorId: 0, action: "holiday_payment", targetType: "holiday_registration", targetId: cur.data.id, detail: `${reference} ${cur.data.amountKobo} kobo` }));
  });
  if (first) await emailConfirmation(ctx, reg.data);
  return "paid";
}

async function emailConfirmation(ctx: Ctx, r: RegDoc) {
  if (r.parentEmail.endsWith("@cash.local")) return;
  const p = (await ctx.fs.get<ProgramDoc>(progPath(r.programId)))?.data;
  if (!p) return;
  const link = holidayChannelUrl(r.reference);
  const text = `Hi ${r.parentName},\n\n${r.childName}'s place in "${p.title}" is confirmed (${naira(r.amountKobo)}).\n\nDates: ${day(p.startDate)} to ${day(p.endDate)}\nTimes: ${p.schedule}\nReference: ${r.reference}\n\nOpen the class channel (create a free Klassroot account or log in): ${link}\n\nKlassroot`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px"><h2>${esc(r.childName)}'s place is confirmed</h2><p>Hi ${esc(r.parentName)}, thank you. ${esc(r.childName)} is registered for <b>${esc(p.title)}</b> (${naira(r.amountKobo)}).</p><p><b>Dates:</b> ${day(p.startDate)} to ${day(p.endDate)}<br><b>Times:</b> ${esc(p.schedule)}<br><b>Reference:</b> ${esc(r.reference)}</p><p><a href="${link}" style="background:#1e3a8a;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;display:inline-block">Open the class channel</a></p><p>Create a free Klassroot account or log in to enter.</p></div>`;
  const sent = await sendEmail(ctx, { from: EMAIL_FROM, to: r.parentEmail, subject: `${r.childName}'s holiday class place is confirmed`, html, text });
  if (!sent.ok) console.error("holiday email failed", sent.error);
}

export async function verifyHoliday(ctx: Ctx, reference: string) {
  const state = await confirmHolidayPayment(ctx, reference);
  if (state !== "paid") return { status: state } as { status: "pending" | "unknown" };
  const reg = (await ctx.fs.get<RegDoc>(regPath(reference)))!.data;
  const p = (await ctx.fs.get<ProgramDoc>(progPath(reg.programId)))!.data;
  return { status: "paid" as const, childName: reg.childName, title: p.title, startDate: p.startDate, endDate: p.endDate, schedule: p.schedule, mode: p.mode, venue: p.venue, whatsappLink: p.whatsappLink ?? null, parentEmail: reg.parentEmail };
}

// ── class channel ──────────────────────────────────────────────────────────
async function adminId(ctx: Ctx, preferred?: number): Promise<number> {
  if (preferred) return preferred;
  const a = (await ctx.fs.query<{ id: number }>(C.users, { where: [["role", "==", "admin"]], limit: 1 }))[0];
  if (!a) throw new HttpError(500, "No admin account found");
  return a.data.id;
}

// Makes sure the programme has its class channel (a classroom with status "holiday", run by the admin) and returns its id.
export async function ensureChannel(ctx: Ctx, programId: number, actorId?: number): Promise<number> {
  const found = (await ctx.fs.get<ProgramDoc>(progPath(programId)))?.data;
  if (!found) throw new HttpError(404, "Programme not found");
  const tutorId = await adminId(ctx, actorId);
  return ctx.fs.transaction(async (tx) => {
    const p = (await tx.get<ProgramDoc>(progPath(programId)))!.data;
    const fields = { title: p.title, description: `Timetable: ${p.schedule}${p.description ? `. ${p.description}` : ""}`, joinLink: p.classLink || null };
    if (p.classroomId) {
      tx.write({ type: "update", path: `${C.classrooms}/${p.classroomId}`, data: fields });
      return p.classroomId;
    }
    const id = await nextNumericId(tx, "classrooms");
    tx.write({ type: "set", path: `${C.classrooms}/${id}`, mustNotExist: true, data: { id, tutorId, ...fields, subject: "Holiday class", priceKobo: 0, capacity: 0, startsAt: new Date(`${p.startDate.toISOString().slice(0, 10)}T09:00:00+01:00`), durationMinutes: 60, status: "holiday", enrollUntil: null, enrolledCount: 0, createdAt: new Date() } });
    tx.write({ type: "update", path: progPath(programId), data: { classroomId: id } });
    return id;
  });
}

// A parent who has paid and is signed in: add the child's seat in the class channel.
export async function claimHoliday(ctx: Ctx, actor: { id: number }, reference: string) {
  const reg = (await ctx.fs.get<RegDoc>(regPath(reference)))?.data;
  if (!reg) throw new HttpError(404, "We couldn't find this registration.");
  if (reg.status !== "paid") {
    if ((await confirmHolidayPayment(ctx, reference)) !== "paid") throw new HttpError(409, "This payment hasn't been confirmed yet. Please wait a minute and try again.");
  }
  if (reg.userId && reg.userId !== actor.id) throw new HttpError(409, "This place has already been linked to another account.");
  const prog = (await ctx.fs.get<ProgramDoc>(progPath(reg.programId)))?.data;
  if (!prog) throw new HttpError(404, "Programme not found");
  const classroomId = prog.classroomId ?? (await ensureChannel(ctx, prog.id));
  await ctx.fs.transaction(async (tx) => {
    const path = `${C.classEnrollments}/${classroomId}_${actor.id}`;
    if (!(await tx.get(path))) {
      const id = await nextNumericId(tx, "classEnrollments");
      tx.write({ type: "set", path, mustNotExist: true, data: { id, classroomId, studentId: actor.id, priceKobo: 0, tutorKobo: 0, createdAt: new Date() } });
      tx.write({ type: "increment", path: `${C.classrooms}/${classroomId}`, field: "enrolledCount", by: 1 });
    }
    tx.write({ type: "update", path: regPath(reference), data: { userId: actor.id } });
    tx.write(notificationWrite(actor.id, { type: "class", title: `${reg.childName} is in ${prog.title}`, body: "Open the class channel for the timetable, notes and the live class link.", link: `/dashboard?tab=classes&class=${classroomId}` }));
  });
  return { classroomId, title: prog.title, childName: reg.childName };
}

// ── admin ──────────────────────────────────────────────────────────────────
export async function adminHoliday(ctx: Ctx) {
  const [progs, paid, pending] = await Promise.all([
    ctx.fs.query<ProgramDoc>(C.holidayPrograms, { limit: 200 }),
    ctx.fs.query<RegDoc>(C.holidayRegistrations, { where: [["status", "==", "paid"]], limit: 2000 }),
    ctx.fs.query<RegDoc>(C.holidayRegistrations, { where: [["status", "==", "pending"]], limit: 300 }),
  ]);
  const cutoff = Date.now() - 2 * 86400_000;
  const regs = [...paid.map((r) => r.data), ...pending.map((r) => r.data).filter((r) => r.createdAt.getTime() >= cutoff)].sort((a, b) => (b.paidAt ?? b.createdAt).getTime() - (a.paidAt ?? a.createdAt).getTime());
  const programs = progs.map((r) => r.data).sort((a, b) => b.startDate.getTime() - a.startDate.getTime()).map((p) => {
    const mine = paid.map((r) => r.data).filter((r) => r.programId === p.id);
    return { id: p.id, title: p.title, description: p.description, ageMin: p.ageMin, ageMax: p.ageMax, mode: p.mode, venue: p.venue, startDate: p.startDate, endDate: p.endDate, schedule: p.schedule, priceKobo: p.priceKobo, seats: p.seats, whatsappLink: p.whatsappLink ?? null, classLink: p.classLink ?? null, active: p.active, classroomId: p.classroomId ?? null, paidCount: mine.length, paidKobo: mine.reduce((s, r) => s + r.amountKobo, 0), joinedCount: mine.filter((r) => r.userId).length };
  });
  return { programs, registrations: regs.map((r) => ({ id: r.id, programId: r.programId, reference: r.reference, childName: r.childName, childAge: r.childAge, parentName: r.parentName, parentPhone: r.parentPhone, parentEmail: r.parentEmail, notes: r.notes ?? null, amountKobo: r.amountKobo, status: r.status, paidAt: r.paidAt ?? null, createdAt: r.createdAt })) };
}

type SaveInput = { id?: number; title: string; description: string; ageMin: number; ageMax: number; mode: "in_person" | "online"; venue: string; startDate: string; endDate: string; schedule: string; priceKobo: number; seats: number; whatsappLink: string; classLink: string; active: boolean };
export async function saveProgram(ctx: Ctx, actor: { id: number }, input: SaveInput) {
  const data = { title: input.title, description: input.description, ageMin: input.ageMin, ageMax: input.ageMax, mode: input.mode, venue: input.mode === "online" ? input.venue || "Live online class on Klassroot" : input.venue, startDate: dayStart(input.startDate), endDate: dayStart(input.endDate), schedule: input.schedule, priceKobo: input.priceKobo, seats: input.seats, whatsappLink: input.whatsappLink || null, classLink: input.classLink || null, active: input.active };
  let id = input.id ?? 0;
  await ctx.fs.transaction(async (tx) => {
    if (input.id) {
      if (!(await tx.get(progPath(input.id)))) throw new HttpError(404, "Programme not found");
      tx.write({ type: "update", path: progPath(input.id), data });
    } else {
      id = await nextNumericId(tx, "holidayPrograms");
      tx.write({ type: "set", path: progPath(id), mustNotExist: true, data: { id, ...data, classroomId: null, createdAt: new Date() } });
    }
    tx.write(auditWrite({ actorId: actor.id, action: input.id ? "holiday.updated" : "holiday.created", targetType: "holiday_program", targetId: id, detail: `${input.title} at ${input.priceKobo} kobo` }));
  });
  const classroomId = await ensureChannel(ctx, id, actor.id);
  return { id, classroomId };
}

export async function addCashSignup(ctx: Ctx, actor: { id: number }, input: { programId: number; childName: string; childAge: number; parentName: string; parentPhone: string; parentEmail: string; amountKobo: number }) {
  const prog = (await ctx.fs.get<ProgramDoc>(progPath(input.programId)))?.data;
  if (!prog) throw new HttpError(404, "Programme not found");
  const reference = randomRef("CASH-", 10);
  await ctx.fs.transaction(async (tx) => {
    const id = await nextNumericId(tx, "holidayRegistrations");
    const now = new Date();
    tx.write({ type: "set", path: regPath(reference), mustNotExist: true, data: { id, programId: prog.id, reference, parentName: input.parentName, parentEmail: input.parentEmail ? input.parentEmail.toLowerCase() : `${reference.toLowerCase()}@cash.local`, parentPhone: input.parentPhone.replace(/[^\d+]/g, ""), childName: input.childName, childAge: input.childAge, notes: "Paid by bank transfer", amountKobo: input.amountKobo, status: "paid", paidAt: now, providerTxId: null, remindedAt: null, createdAt: now, userId: null } satisfies RegDoc });
    tx.write(auditWrite({ actorId: actor.id, action: "holiday.cash_added", targetType: "holiday_registration", targetId: id, detail: `${reference} ${input.amountKobo} kobo` }));
  });
  return { reference };
}

// Emails parents (at most 40 per press, because of the Worker's limit on outside calls; press again for the rest).
export async function remindParents(ctx: Ctx, actor: { id: number }, input: { programId: number; message: string }) {
  const prog = (await ctx.fs.get<ProgramDoc>(progPath(input.programId)))?.data;
  if (!prog) throw new HttpError(404, "Programme not found");
  const regs = (await ctx.fs.query<RegDoc>(C.holidayRegistrations, { where: [["programId", "==", prog.id], ["status", "==", "paid"]], limit: 500 }))
    .map((r) => r.data).filter((r) => !r.parentEmail.endsWith("@cash.local") && (!r.remindedAt || r.remindedAt.getTime() < Date.now() - 6 * 3600_000)).slice(0, 40);
  let sent = 0, failed = 0;
  const done: RegDoc[] = [];
  for (const r of regs) {
    const link = holidayChannelUrl(r.reference);
    const note = input.message ? `${input.message}\n\n` : "";
    const text = `Hi ${r.parentName},\n\n${note}Reminder for ${r.childName}: "${prog.title}", ${day(prog.startDate)} to ${day(prog.endDate)}, ${prog.schedule}.\n\nOpen the class channel: ${link}\n\nKlassroot`;
    const html = `<div style="font-family:Arial,sans-serif;max-width:520px"><p>Hi ${esc(r.parentName)},</p>${input.message ? `<p>${esc(input.message).replace(/\n/g, "<br>")}</p>` : ""}<p>Reminder for ${esc(r.childName)}: <b>${esc(prog.title)}</b><br>${day(prog.startDate)} to ${day(prog.endDate)}, ${esc(prog.schedule)}</p><p><a href="${link}" style="background:#1e3a8a;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;display:inline-block">Open the class channel</a></p></div>`;
    const res = await sendEmail(ctx, { from: EMAIL_FROM, to: r.parentEmail, subject: `Reminder: ${prog.title}`, html, text });
    if (res.ok) { sent++; done.push(r); } else failed++;
  }
  if (done.length) await ctx.fs.commit([...done.map((r) => ({ type: "update" as const, path: regPath(r.reference), data: { remindedAt: new Date() } })), auditWrite({ actorId: actor.id, action: "holiday.reminded", targetType: "holiday_program", targetId: prog.id, detail: `${sent} sent` })]);
  return { sent, failed };
}
