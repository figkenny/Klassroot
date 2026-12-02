// Sends email through Resend (https://resend.com) using the RESEND_API_KEY secret in Cloudflare.
// Floot's built-in email is not available outside Floot. The sending domain (mail.klassroot.com) must be verified in Resend.
import type { Ctx } from "./context";

export async function sendEmail(ctx: Ctx, m: { from: string; to: string; subject: string; html: string; text: string }): Promise<{ ok: boolean; error?: string }> {
  if (!ctx.env.RESEND_API_KEY) return { ok: false, error: "RESEND_API_KEY is not set in the Worker (run the 'Set email key' workflow)" };
  try {
    const res = await ctx.fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${ctx.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(m),
    });
    return res.ok ? { ok: true } : { ok: false, error: `Resend ${res.status}: ${(await res.text()).slice(0, 300)}` };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

// Up to 100 different emails in one request (Resend's batch API). Returns how many Resend accepted.
export async function sendEmailBatch(ctx: Ctx, list: { from: string; to: string; subject: string; html: string; text: string }[]): Promise<{ sent: number; failed: number; error?: string }> {
  if (!list.length) return { sent: 0, failed: 0 };
  if (!ctx.env.RESEND_API_KEY) return { sent: 0, failed: list.length, error: "RESEND_API_KEY is not set in the Worker (run the 'Set email key' workflow)" };
  let sent = 0, failed = 0, error: string | undefined;
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    try {
      const res = await ctx.fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${ctx.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(chunk),
      });
      if (res.ok) sent += chunk.length;
      else { failed += chunk.length; error = `Resend ${res.status}: ${(await res.text()).slice(0, 300)}`; }
    } catch (e) {
      failed += chunk.length; error = String(e);
    }
  }
  return { sent, failed, error };
}
