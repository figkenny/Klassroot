// Sends email through Resend (https://resend.com) using the RESEND_API_KEY secret in Cloudflare.
// Floot's built-in email is not available outside Floot. The sending domain (mail.klassroot.com) must be verified in Resend.
import type { Ctx } from "./context";

export async function sendEmail(ctx: Ctx, m: { from: string; to: string; subject: string; html: string; text: string }): Promise<{ ok: boolean; error?: string }> {
  if (!ctx.env.RESEND_API_KEY) return { ok: false, error: "RESEND_API_KEY is not set" };
  try {
    const res = await ctx.fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${ctx.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(m),
    });
    return res.ok ? { ok: true } : { ok: false, error: `Resend ${res.status}` };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
