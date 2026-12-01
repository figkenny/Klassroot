// Rules for suspended and removed accounts, shared by the server, the admin pages and the automated tests.

export type AccountState = "active" | "suspended" | "removed";

type Restriction = { suspendedUntil: Date | string | null; removedAt: Date | string | null };

const ms = (v: Date | string | null): number | null => (v === null ? null : new Date(v).getTime());

// removed beats suspended; a suspension that has passed no longer counts
export const accountState = (r: Restriction, now: Date = new Date()): AccountState => {
  if (r.removedAt !== null) return "removed";
  const until = ms(r.suspendedUntil);
  return until !== null && until > now.getTime() ? "suspended" : "active";
};

export const MAX_SUSPENSION_DAYS = 730;

export const SUSPENSION_PRESETS = [
  { days: 1, label: "1 day" },
  { days: 3, label: "3 days" },
  { days: 7, label: "7 days" },
  { days: 14, label: "14 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
] as const;

export const untilFromDays = (days: number, now: Date = new Date()): Date => new Date(now.getTime() + days * 86_400_000);

// Is a chosen end time acceptable? (in the future, and not more than two years away)
export const validSuspensionEnd = (until: Date, now: Date = new Date()): boolean =>
  until.getTime() > now.getTime() + 60_000 && until.getTime() <= now.getTime() + MAX_SUSPENSION_DAYS * 86_400_000;

// Shown to the person when they try to sign in. Dates are shown in Nigeria time.
export const blockedMessage = (r: Restriction & { suspensionReason?: string | null }, now: Date = new Date()): string | null => {
  const state = accountState(r, now);
  if (state === "removed") return "This account has been permanently removed. If you think this is a mistake, contact Klassroot support.";
  if (state === "suspended") {
    const until = new Date(r.suspendedUntil as Date | string).toLocaleString("en-NG", {
      timeZone: "Africa/Lagos",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    const why = r.suspensionReason?.trim();
    return `Your account is suspended until ${until} (Nigeria time).${why ? ` Reason: ${why}` : ""}`;
  }
  return null;
};
