// One-time email to members: "Klassroot is now on Telegram". Run from GitHub → Actions → "Email members about Telegram".
//   MODE=count     only counts who would get it (nothing is sent)
//   MODE=test      sends it to the admin accounts only
//   MODE=everyone  sends it to members who have not had it yet, at most LIMIT per run
// Each member gets it once: a marker is saved per person, so running it again (e.g. the next day, when Resend's daily
// allowance resets) only reaches the people still waiting. Removed and suspended accounts are skipped.
import { C } from "../collections";
import { makeCtx } from "../context";
import { sendEmailBatch } from "../email";

const FROM = "Klassroot <noreply@mail.klassroot.com>";
const BOT = "https://t.me/klassrootBot";
const MARK = "announcements/telegram-2026/sent";
const SUBJECT = "Klassroot is now on Telegram 📢";

type U = { id: number; email: string; displayName: string; role: string; suspendedUntil?: Date | null; removedAt?: Date | null };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function message(name: string) {
  const first = (name || "there").split(" ")[0];
  const text =
    `Hi ${first},\n\nKlassroot is now on Telegram! Our bot shows you new live classes, courses and holiday coaching for children as soon as they open, and answers your questions any time.\n\n` +
    `Open it here: ${BOT}\n\nTap Start, then "Join our channel" to get one short update a day. You can share it with friends from the same menu.\n\n` +
    `Thank you for learning with Klassroot.\nThe Klassroot team\n\nYou are getting this one-time email because you have a Klassroot account.`;
  const html =
    `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;max-width:520px;margin:auto;color:#14203a;line-height:1.5">` +
    `<p>Hi ${esc(first)},</p><p><b>Klassroot is now on Telegram!</b> Our bot shows you new live classes, courses and holiday coaching for children as soon as they open, and answers your questions any time.</p>` +
    `<p style="text-align:center;margin:26px 0"><a href="${BOT}" style="background:#229ed9;color:#fff;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:999px;display:inline-block">Open Klassroot on Telegram</a></p>` +
    `<p>Tap <b>Start</b>, then <b>Join our channel</b> to get one short update a day. You can share it with friends from the same menu.</p>` +
    `<p>Thank you for learning with Klassroot.<br>The Klassroot team</p>` +
    `<p style="color:#778;font-size:12px">You are getting this one-time email because you have a Klassroot account.</p></div>`;
  return { subject: SUBJECT, text, html };
}

async function main() {
  const j = JSON.parse(process.env.KEY ?? "{}");
  const mode = (process.env.MODE ?? "count").trim();
  const limit = Math.max(1, Math.min(3000, Number(process.env.LIMIT ?? "100") || 100));
  const ctx = makeCtx({ FIREBASE_PROJECT_ID: j.project_id, FIREBASE_CLIENT_EMAIL: j.client_email, FIREBASE_PRIVATE_KEY: j.private_key, JWT_SECRET: "unused", RESEND_API_KEY: process.env.RESEND_API_KEY || undefined });
  if (mode !== "count" && !process.env.RESEND_API_KEY) throw new Error("The GitHub secret RESEND_API_KEY is empty, so no email can be sent.");

  // everyone with an email, active accounts only
  const users: U[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await ctx.fs.query<U>(C.users, { limit: 300, ...(after ? { startAfterPath: after } : {}) });
    users.push(...page.map((d) => d.data));
    if (page.length < 300) break;
    after = page[page.length - 1].path;
  }
  const now = Date.now();
  const seen = new Set<string>();
  const active = users.filter((u) => {
    const e = (u.email ?? "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || seen.has(e) || u.removedAt || (u.suspendedUntil && new Date(u.suspendedUntil).getTime() > now)) return false;
    seen.add(e);
    return true;
  });
  const done = new Set((await ctx.fs.query<{ userId: number }>("sent", { parent: "announcements/telegram-2026", limit: 10000 })).map((d) => d.data.userId));
  const waiting = active.filter((u) => !done.has(u.id));
  console.log(`Members with an email: ${active.length}. Already emailed: ${done.size}. Still waiting: ${waiting.length}.`);

  if (mode === "count") { console.log("Count only: nothing was sent. Run again with mode 'test' or 'everyone'."); return; }
  const targets = mode === "test" ? active.filter((u) => u.role === "admin") : waiting.slice(0, limit);
  if (!targets.length) { console.log(mode === "test" ? "No admin account has an email." : "Everyone has already had it."); return; }

  let sent = 0;
  for (let i = 0; i < targets.length; i += 100) {
    const chunk = targets.slice(i, i + 100);
    const r = await sendEmailBatch(ctx, chunk.map((u) => ({ from: FROM, to: u.email.trim(), ...message(u.displayName) })));
    if (r.sent === 0) { console.log(`Resend refused this batch: ${r.error ?? "unknown"}. Stopping (if it is the daily limit, run again tomorrow).`); break; }
    sent += r.sent;
    if (mode === "everyone") await ctx.fs.commit(chunk.map((u) => ({ type: "set" as const, path: `${MARK}/${u.id}`, data: { userId: u.id, at: new Date() } })));
  }
  console.log(mode === "test" ? `Test sent to ${sent} admin email(s): ${targets.map((u) => u.email).join(", ")}` : `Sent ${sent}. Still waiting after this run: ${waiting.length - sent}.`);
}

if (process.argv[1]?.endsWith("announceTelegram.ts")) main().catch((e) => { console.error(e); process.exit(1); });
