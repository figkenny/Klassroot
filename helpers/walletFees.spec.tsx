import { cashoutFeeKobo, cashoutNetKobo, withdrawalFeeKobo, withdrawalNetKobo } from "./walletFees";

describe("wallet fees", () => {
  it("takes 8 percent of a withdrawal", () => {
    expect(withdrawalFeeKobo(100_000)).toBe(8_000); // ₦1,000 -> ₦80 fee
    expect(withdrawalNetKobo(100_000)).toBe(92_000);
    expect(withdrawalFeeKobo(123_456) + withdrawalNetKobo(123_456)).toBe(123_456);
  });
  it("takes 30 percent when gift money is cashed out", () => {
    expect(cashoutFeeKobo(100_000)).toBe(30_000);
    expect(cashoutNetKobo(100_000)).toBe(70_000);
    expect(cashoutFeeKobo(33_333) + cashoutNetKobo(33_333)).toBe(33_333);
  });
});
