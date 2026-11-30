// Pure rules for invite commissions (shared by the server, the screens and the automated tests).
// A member can invite others to ONE class, course or quiz competition. When an invitee pays to join it, the inviter earns a
// percentage of what the invitee paid. The commission is paid by Klassroot out of its own share; the tutor's share and the
// quiz prize pool are not touched.
export const INVITE_DEFAULT_BPS = 500; // 5%
export const INVITE_MAX_BPS = 2000; // the admin cannot set more than 20%
export const INVITE_WINDOW_DAYS = 30;

export type InviteKind = "class" | "course" | "quiz";
export const INVITE_KINDS: InviteKind[] = ["class", "course", "quiz"];

export const clampBps = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.min(INVITE_MAX_BPS, Math.round(n))) : INVITE_DEFAULT_BPS);

// rounded DOWN so Klassroot never pays out more than the percentage
export const commissionKobo = (paidKobo: number, bps: number): number =>
  paidKobo > 0 && bps > 0 ? Math.floor((paidKobo * bps) / 10000) : 0;

export const percentLabel = (bps: number): string => `${Math.round(bps) / 100}%`;

// The invitation that counts is the LAST one the invitee opened before they paid, as long as it was opened no more than 30
// days earlier. An invitation opened after paying never counts.
export function pickTouch<T extends { createdAt: Date | string }>(touches: T[], paidAt: Date | string): T | null {
  const paid = new Date(paidAt).getTime();
  const windowMs = INVITE_WINDOW_DAYS * 24 * 3600 * 1000;
  let best: T | null = null;
  for (const t of touches) {
    const at = new Date(t.createdAt).getTime();
    if (at <= paid && paid - at <= windowMs && (best === null || at > new Date(best.createdAt).getTime())) best = t;
  }
  return best;
}