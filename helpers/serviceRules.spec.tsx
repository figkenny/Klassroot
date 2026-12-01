import { splitServicePrice } from "./serviceRules";

describe("splitServicePrice", () => {
  it("keeps 25% for Klassroot and pays the provider 75%", () => {
    expect(splitServicePrice(400_000)).toEqual({ feeKobo: 100_000, workerKobo: 300_000 });
  });
  it("never loses a kobo to rounding", () => {
    const r = splitServicePrice(50_001);
    expect(r.feeKobo + r.workerKobo).toBe(50_001);
  });
});
