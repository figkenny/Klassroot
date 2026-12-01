import { KP_SEASON_DAYS, KP_SUPPLY_CAP, addDays, allocate, clampToCap, credibilityLevel, dailyPool, expiryOf, kpDiscount, seasonOf, splitPool } from "./kpRules";

describe("Klassroot Points rules", () => {
  it("halves the pool every season and stays under the supply cap", () => {
    expect(dailyPool(0)).toBe(400_000);
    expect(dailyPool(1)).toBe(200_000);
    let total = 0;
    for (let s = 0; s < 60; s++) total += dailyPool(s) * KP_SEASON_DAYS;
    expect(total).toBeLessThanOrEqual(KP_SUPPLY_CAP);
  });

  it("works out the season and the day inside it", () => {
    expect(seasonOf("2026-11-08", "2026-11-08")).toEqual({ season: 0, dayOfSeason: 1, daysLeft: KP_SEASON_DAYS - 1, isFirstDay: true });
    const next = addDays("2026-11-08", KP_SEASON_DAYS);
    expect(seasonOf(next, "2026-11-08").season).toBe(1);
    expect(seasonOf(next, "2026-11-08").isFirstDay).toBe(true);
  });

  it("shares a pool in proportion and never hands out more than the pool", () => {
    const out = allocate(1000, new Map([[1, 1], [2, 1], [3, 1]]));
    const sum = [...out.values()].reduce((a, b) => a + b, 0);
    expect(sum).toBeLessThanOrEqual(1000);
    expect(out.get(1)).toBe(333);
    expect(allocate(1000, new Map()).size).toBe(0);
  });

  it("splits the pool into activity and lock bonus", () => {
    expect(splitPool(400_000)).toEqual({ activity: 360_000, lock: 40_000 });
  });

  it("expires a tenth of unlocked points", () => {
    expect(expiryOf(1000)).toBe(100);
    expect(expiryOf(-5)).toBe(0);
  });

  it("only discounts up to 20% of Klassroot's own fee", () => {
    expect(kpDiscount(100_000, 5_000)).toEqual({ discountKobo: 1_000, kpUsed: 1_000 });
    expect(kpDiscount(400, 5_000)).toEqual({ discountKobo: 400, kpUsed: 400 });
    expect(kpDiscount(0, 5_000).discountKobo).toBe(0);
    expect(kpDiscount(500, 0).discountKobo).toBe(0);
  });

  it("works out credibility levels", () => {
    expect(credibilityLevel(0)).toEqual({ name: null, next: { name: "Bronze", needed: 5_000 } });
    expect(credibilityLevel(60_000).name).toBe("Silver");
    expect(credibilityLevel(300_000)).toEqual({ name: "Gold", next: null });
  });

  it("clamps to the cap", () => {
    expect(clampToCap(100, KP_SUPPLY_CAP - 40)).toBe(40);
    expect(clampToCap(100, KP_SUPPLY_CAP)).toBe(0);
  });
});
