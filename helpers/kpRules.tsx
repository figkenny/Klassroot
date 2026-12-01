// Klassroot Points (KP): pure rules shared by the server, the screens and the tests (browser-safe, no database imports).
//
// KP is EARNED by learning and teaching, never bought, and has no promised value. A fixed daily pool is shared by everyone
// in proportion to what they did that day (Proof of Learning). The pool halves every season, so total supply is capped.

export const KP_SEASON_DAYS = 120;
export const KP_DEFAULT_DAILY_POOL = 400_000; // season 1; halves every season, so everything ever issued stays under KP_SUPPLY_CAP
export const KP_SUPPLY_CAP = 96_000_000;
export const KP_LOCK_SHARE_PERCENT = 10; // this part of each day's pool is the bonus shared among people who locked KP
export const KP_EXPIRY_PERCENT = 10; // at each new season this part of everyone's unlocked KP expires and goes back into that day's pool
export const KP_KOBO_PER_KP = 1; // 100 KP = ₦1 off Klassroot's own service fee (never taken from the tutor)
export const KP_LOCK_PERIODS = [
  { days: 1, multiplier: 1 },
  { days: 7, multiplier: 2 },
  { days: 30, multiplier: 4 },
  { days: 90, multiplier: 8 },
] as const;
export const KP_MIN_LOCK = 1_000;

export const lockMultiplier = (days: number): number => KP_LOCK_PERIODS.find((p) => p.days === days)?.multiplier ?? 0;

const DAY_MS = 24 * 3600_000;

// Days are counted on the Lagos calendar, as "YYYY-MM-DD".
export const lagosDay = (d: Date = new Date()): string => d.toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
const dayNumber = (day: string): number => Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

// Season 0 is the first season. Returns the season, the day inside it (1-based) and the days left.
export const seasonOf = (day: string, launchDay: string) => {
  const n = Math.max(0, dayNumber(day) - dayNumber(launchDay));
  const season = Math.floor(n / KP_SEASON_DAYS);
  const dayOfSeason = (n % KP_SEASON_DAYS) + 1;
  return { season, dayOfSeason, daysLeft: KP_SEASON_DAYS - dayOfSeason, isFirstDay: dayOfSeason === 1 };
};

export const dailyPool = (season: number, base: number = KP_DEFAULT_DAILY_POOL): number => (season >= 40 ? 0 : Math.floor(base / 2 ** season));

// How much of a day's pool goes to the lock bonus, and the rest to Proof of Learning
export const splitPool = (pool: number) => {
  const lock = Math.floor((pool * KP_LOCK_SHARE_PERCENT) / 100);
  return { activity: pool - lock, lock };
};

// Shares a pool by weight. Rounds down, so never more than the pool is handed out.
export const allocate = (pool: number, weights: Map<number, number>): Map<number, number> => {
  const total = [...weights.values()].reduce((a, b) => a + b, 0);
  const out = new Map<number, number>();
  if (pool <= 0 || total <= 0) return out;
  for (const [id, w] of weights) {
    const share = Math.floor((pool * w) / total);
    if (share > 0) out.set(id, share);
  }
  return out;
};

export const expiryOf = (unlockedBalance: number): number => Math.floor((Math.max(0, unlockedBalance) * KP_EXPIRY_PERCENT) / 100);

// KP can pay for part of Klassroot's own fee on a class. The tutor still receives their full share.
// At most 20% of the fee can be paid with points, so Klassroot always keeps most of its fee.
export const KP_MAX_FEE_DISCOUNT_PERCENT = 20;
// Display-only conversion: default naira per US dollar (the admin can change it)
export const NGN_PER_USD = 1550;
// Dollar worth of an amount of points, at 100 KP = ₦1 (display only; KP has no cash value)
export const kpToUsd = (kp: number, ngnPerUsd: number = NGN_PER_USD) => kp / 100 / ngnPerUsd;
export function formatUsd(usd: number) {
  const digits = usd >= 1 ? 2 : usd >= 0.01 ? 3 : 4;
  return `$${usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: digits })}`;
}
// on days with a paid sale, this share of each member's activity points becomes credibility instead of spendable points
export const KP_CREDIBILITY_SHARE_PERCENT = 40;
export const kpDiscount = (availableKp: number, feeKobo: number) => {
  const maxKobo = Math.floor((Math.max(0, feeKobo) * KP_MAX_FEE_DISCOUNT_PERCENT) / 100);
  const discountKobo = Math.max(0, Math.min(Math.floor(availableKp * KP_KOBO_PER_KP), maxKobo));
  return { discountKobo, kpUsed: Math.ceil(discountKobo / KP_KOBO_PER_KP) };
};

// Credibility: on a day with no paid sale, nobody is given spendable points. The day's share-out becomes credibility instead,
// shown as a badge on the member's profile.
export const CREDIBILITY_LEVELS = [
  { name: "Bronze", from: 5_000 },
  { name: "Silver", from: 50_000 },
  { name: "Gold", from: 250_000 },
] as const;

export const credibilityLevel = (score: number): { name: string | null; next: { name: string; needed: number } | null } => {
  let name: string | null = null;
  for (const l of CREDIBILITY_LEVELS) if (score >= l.from) name = l.name;
  const nextLevel = CREDIBILITY_LEVELS.find((l) => score < l.from);
  return { name, next: nextLevel ? { name: nextLevel.name, needed: nextLevel.from - score } : null };
};

// Never issue more than the cap
export const clampToCap = (wanted: number, alreadyIssued: number): number => Math.max(0, Math.min(wanted, KP_SUPPLY_CAP - alreadyIssued));
