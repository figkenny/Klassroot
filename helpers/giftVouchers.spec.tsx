import { CODE_ALPHABET, expiryFrom, formatCode, makeCode, normalizeCode, shownStatus, validVoucherAmount, voucherFeeKobo } from "./giftVouchers";

describe("gift vouchers", () => {
  it("makes codes that read back as themselves", () => {
    let i = 0;
    const code = makeCode(() => i++ % CODE_ALPHABET.length);
    expect(code).toMatch(/^KLAS-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(normalizeCode(code)).toBe(code);
  });
  it("accepts the ways people type a code", () => {
    const code = formatCode("ABCDEFGHJKLM");
    expect(normalizeCode("klas abcd efgh jklm")).toBe(code);
    expect(normalizeCode("abcdefghjklm")).toBe(code);
    expect(normalizeCode(" KLAS-ABCD-EFGH-JKLM ")).toBe(code);
  });
  it("rejects things that can't be codes", () => {
    expect(normalizeCode("")).toBeNull();
    expect(normalizeCode("KLAS-ABCD")).toBeNull();
    expect(normalizeCode("KLAS-ABC0-EFGH-JKLM")).toBeNull(); // 0 is not in the alphabet
  });
  it("charges a 5 percent fee on top of the value", () => {
    expect(voucherFeeKobo(100_000)).toBe(5_000); // ₦1,000 voucher costs ₦1,050
    expect(voucherFeeKobo(50_000)).toBe(2_500);
    expect(voucherFeeKobo(10_000_000)).toBe(500_000);
  });
  it("limits the amount", () => {
    expect(validVoucherAmount(50_000)).toBe(true);
    expect(validVoucherAmount(49_999)).toBe(false);
    expect(validVoucherAmount(10_000_001)).toBe(false);
    expect(validVoucherAmount(1000.5)).toBe(false);
  });
  it("treats an active voucher past its date as expired", () => {
    const now = new Date("2026-11-05T12:00:00Z");
    expect(shownStatus({ status: "active", expiresAt: expiryFrom(now) }, now)).toBe("active");
    expect(shownStatus({ status: "active", expiresAt: "2026-11-01T00:00:00Z" }, now)).toBe("expired");
    expect(shownStatus({ status: "redeemed", expiresAt: "2026-11-01T00:00:00Z" }, now)).toBe("redeemed");
    expect(expiryFrom(now).toISOString().slice(0, 10)).toBe("2027-11-05");
  });
});
