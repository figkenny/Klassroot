import { computeQuizPayouts, poolPercentFor, SPONSOR_ADMIN_PERCENT, SPONSOR_POOL_PERCENT } from "./quizRules";

describe("sponsored quiz payouts", () => {
  const positions = Array.from({ length: 10 }, (_, i) => i + 1);
  const fund = 5_000_000; // 50,000 naira in kobo

  it("pays 75% of the sponsor fund to winners and Klassroot keeps 25%", () => {
    expect(SPONSOR_POOL_PERCENT + SPONSOR_ADMIN_PERCENT).toBe(100);
    const pay = computeQuizPayouts(fund, positions, poolPercentFor(true));
    expect(pay.poolKobo).toBe(3_750_000);
    expect(pay.adminKobo).toBe(1_250_000);
    expect(Object.values(pay.prizes).reduce((s, n) => s + n, 0)).toBe(pay.poolKobo);
  });

  it("still pays the whole pool when fewer than 10 people are placed", () => {
    const pay = computeQuizPayouts(fund, [1, 2, 3], poolPercentFor(true));
    expect(Object.values(pay.prizes).reduce((s, n) => s + n, 0)).toBe(pay.poolKobo);
    expect(pay.adminKobo).toBe(fund - pay.poolKobo);
  });

  it("keeps the normal 60/40 split for paid quizzes", () => {
    const pay = computeQuizPayouts(1_000_000, positions, poolPercentFor(false));
    expect(pay.poolKobo).toBe(600_000);
    expect(pay.adminKobo).toBe(400_000);
  });
});
