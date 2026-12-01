import { postInviteSettle } from "../endpoints/invite/settle_POST.schema";
import type { InviteKind } from "./inviteRules";

// Browser side. The invite the person last opened is remembered for 30 days so it still counts after they sign up or log in.
export type PendingInvite = { code: string; kind: InviteKind; id: number; at: number };
const KEY = "klassroot_invite";
const DAY = 24 * 3600 * 1000;

export const savePendingInvite = (i: Omit<PendingInvite, "at">) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...i, at: Date.now() }));
  } catch {
    // private browsing: the invite just won't be remembered
  }
};

export const readPendingInvite = (): PendingInvite | null => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as PendingInvite;
    if (!v || typeof v.code !== "string" || !["class", "course", "quiz"].includes(v.kind) || !Number.isInteger(v.id) || Date.now() - v.at > 30 * DAY) return null;
    return v;
  } catch {
    return null;
  }
};

export const clearPendingInvite = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
};

export const inviteLink = (code: string, kind: InviteKind, id: number) => `${window.location.origin}/invite?ref=${encodeURIComponent(code)}&kind=${kind}&id=${id}`;

// Where an invite leads inside the app
export const invitePath = (kind: InviteKind, id: number) =>
  kind === "class" ? `/dashboard?tab=classes#class-${id}` : kind === "course" ? `/dashboard?tab=courses&course=${id}` : `/quiz#quiz-${id}`;

// After someone joins something: pays whoever invited them (if anyone did). Never blocks or fails the join.
export const settleInvites = (onDone?: () => void) => {
  postInviteSettle()
    .then(() => onDone?.())
    .catch(() => undefined);
};