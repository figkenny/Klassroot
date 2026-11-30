import { isPaymentDay } from "./paymentDay";

describe("payment day", () => {
  it("is Friday in Nigeria time", () => {
    expect(isPaymentDay(new Date("2026-11-06T10:00:00+01:00"))).toBe(true); // Friday
    expect(isPaymentDay(new Date("2026-11-06T00:30:00+01:00"))).toBe(true); // just after midnight Friday in Lagos (Thursday in UTC)
    expect(isPaymentDay(new Date("2026-11-06T23:30:00+01:00"))).toBe(true);
  });
  it("is open every other day", () => {
    expect(isPaymentDay(new Date("2026-11-05T23:59:00+01:00"))).toBe(false); // Thursday
    expect(isPaymentDay(new Date("2026-11-07T00:01:00+01:00"))).toBe(false); // Saturday
    expect(isPaymentDay(new Date("2026-11-02T12:00:00+01:00"))).toBe(false); // Monday
  });
});
