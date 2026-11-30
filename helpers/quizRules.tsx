// Pure quiz-arena rules shared by the server and the screens.
// 60% of all entry fees is the prize pool, 40% belongs to Klassroot Admin.
// Pool split: 1st 50%, 2nd 25%, 3rd 10%, and 15% shared equally by 4th-10th (as many as exist).
export const PRIZE_POOL_PERCENT = 60;
export const PLAY_STAGES = ["state_round", "quarter_final", "semi_final", "final"] as const;
export const stageLabel: Record<string, string> = {
  registration: "Registration open",
  enrolment_closed: "Enrolment closed",
  knockout: "Knockout stage",
  state_round: "Group round",
  quarter_final: "Quarter-final",
  semi_final: "Semi-final",
  final: "Final",
  completed: "Completed",
  cancelled: "Cancelled",
};

// Sponsored quizzes: students enter free. The sponsor funds the prizes and Klassroot keeps 25% of that fund.
export const SPONSOR_ADMIN_PERCENT = 25;
export const SPONSOR_POOL_PERCENT = 100 - SPONSOR_ADMIN_PERCENT;
export const MIN_SPONSOR_FUND_NAIRA = 100_000;
export const MAX_SPONSOR_FUND_NAIRA = 10_000_000;
// the share of `totalKobo` (entry fees, or the sponsor's fund) that is paid out as prizes
export const poolPercentFor = (sponsored: boolean | undefined | null) => (sponsored ? SPONSOR_POOL_PERCENT : PRIZE_POOL_PERCENT);

export function computeQuizPayouts(totalKobo: number, positions: number[], poolPercent: number = PRIZE_POOL_PERCENT) {
  const poolKobo = Math.floor((totalKobo * poolPercent) / 100);
  const pos = positions.filter((p) => p >= 1 && p <= 10);
  const groups = [
    { w: 5000, m: pos.filter((p) => p === 1) },
    { w: 2500, m: pos.filter((p) => p === 2) },
    { w: 1000, m: pos.filter((p) => p === 3) },
    { w: 1500, m: pos.filter((p) => p >= 4) },
  ].filter((g) => g.m.length > 0);
  const prizes: Record<number, number> = {};
  if (groups.length === 0) return { poolKobo: 0, adminKobo: totalKobo, prizes };
  const totalW = groups.reduce((s, g) => s + g.w, 0);
  let paid = 0;
  for (const g of groups) {
    const each = Math.floor(Math.floor((poolKobo * g.w) / totalW) / g.m.length);
    for (const p of g.m) {
      prizes[p] = each;
      paid += each;
    }
  }
  prizes[Math.min(...pos)] += poolKobo - paid; // rounding leftovers go to the best place
  return { poolKobo, adminKobo: totalKobo - poolKobo, prizes };
}