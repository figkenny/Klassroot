import { createHash } from "crypto";

// Backend only. Forgot-password helpers. A reset link holds a random secret token; only its SHA-256 hash is stored, so a
// leaked database cannot be used to reset anyone's password. Each token works once and expires after an hour.
export const RESET_TTL_MS = 60 * 60 * 1000;
export const MAX_RESETS_PER_HOUR = 3;

export const hashResetToken = (token: string): string => createHash("sha256").update(token).digest("hex");

// Mail is sent from the Klassroot domain. The domain must be verified for sending in Floot's Email tab.
// We use the "mail" subdomain so it can't clash with any email forwarding or mailboxes set up on klassroot.com itself.
export const EMAIL_FROM = "Klassroot <noreply@mail.klassroot.com>";

// The reset link must point at OUR site. The Origin header comes from the caller, so it is only used when it is one of our
// own addresses; anything else (a forged header) falls back to the main address, so a link can never be sent to another site.
const OUR_ORIGINS = ["https://www.klassroot.com", "https://klassroot.com", "https://klassroot.floot.app"];
export const safeOrigin = (request: Request): string => {
  const candidates = [request.headers.get("origin"), (() => { try { return new URL(request.url).origin; } catch { return null; } })()];
  for (const c of candidates) if (c && OUR_ORIGINS.includes(c)) return c;
  return OUR_ORIGINS[0];
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const resetEmail = (name: string, link: string) => ({
  subject: "Reset your Klassroot password",
  text:
    `Hi ${name},\n\nWe received a request to reset your Klassroot password. Open this link to choose a new one (it works once and expires in 1 hour):\n\n${link}\n\n` +
    "If you didn't ask for this, you can ignore this email. Your password will not change.\n\nKlassroot",
  html:
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:auto;color:#0a1b3f">` +
    `<h2 style="margin:0 0 12px">Reset your password</h2>` +
    `<p>Hi ${esc(name)},</p>` +
    `<p>We received a request to reset your Klassroot password. Tap the button to choose a new one. The link works once and expires in 1 hour.</p>` +
    `<p><a href="${esc(link)}" style="display:inline-block;background:#1d5bf0;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">Choose a new password</a></p>` +
    `<p style="font-size:13px;color:#52607d">Or paste this address into your browser:<br>${esc(link)}</p>` +
    `<p style="font-size:13px;color:#52607d">If you didn't ask for this, you can ignore this email. Your password will not change.</p>` +
    `<p style="font-size:13px;color:#52607d">Klassroot: Rooted in knowledge. Growing your future.</p></div>`,
});

export const passwordChangedEmail = (name: string) => ({
  subject: "Your Klassroot password was changed",
  text: `Hi ${name},\n\nYour Klassroot password was just changed and you were signed out everywhere. If this wasn't you, reset your password again straight away and contact support.\n\nKlassroot`,
  html:
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:auto;color:#0a1b3f"><h2>Your password was changed</h2>` +
    `<p>Hi ${esc(name)},</p><p>Your Klassroot password was just changed and you were signed out on all devices.</p>` +
    `<p>If this wasn't you, reset your password again straight away and contact support.</p></div>`,
});