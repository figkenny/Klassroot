import { INVITE_DEFAULT_BPS, INVITE_MAX_BPS, clampBps, commissionKobo, percentLabel, pickTouch } from "./inviteRules";

describe("invite commission maths", () => {
  it("pays 5% of what the invitee paid, rounded down", () => {
    expect(commissionKobo(200000, 500)).toBe(10000); // ₦2,000 -> ₦100
    expect(commissionKobo(3333, 500)).toBe(166);
    expect(commissionKobo(19, 500)).toBe(0);
    expect(commissionKobo(50000, 1000)).toBe(5000);
  });
  it("pays nothing for free items or when switched off", () => {
    expect(commissionKobo(0, 500)).toBe(0);
    expect(commissionKobo(100000, 0)).toBe(0);
    expect(commissionKobo(-5, 500)).toBe(0);
  });
  it("keeps the percentage between 0 and 20%", () => {
    expect(clampBps(500)).toBe(500);
    expect(clampBps(-10)).toBe(0);
    expect(clampBps(99999)).toBe(INVITE_MAX_BPS);
    expect(clampBps(Number.NaN)).toBe(INVITE_DEFAULT_BPS);
    expect(percentLabel(500)).toBe("5%");
    expect(percentLabel(250)).toBe("2.5%");
  });
});

describe("which invitation counts", () => {
  const day = 24 * 3600 * 1000;
  const paid = new Date("2026-11-10T12:00:00Z");
  const at = (ms: number) => new Date(paid.getTime() + ms).toISOString();
  it("uses the last invitation opened before paying", () => {
    const t = pickTouch([{ id: 1, createdAt: at(-5 * day) }, { id: 2, createdAt: at(-2 * day) }, { id: 3, createdAt: at(-9 * day) }], paid);
    expect(t?.id).toBe(2);
  });
  it("ignores an invitation opened after paying", () => {
    expect(pickTouch([{ id: 1, createdAt: at(60_000) }], paid)).toBeNull();
    expect(pickTouch([{ id: 1, createdAt: at(60_000) }, { id: 2, createdAt: at(-day) }], paid)?.id).toBe(2);
  });
  it("ignores an invitation older than 30 days", () => {
    expect(pickTouch([{ id: 1, createdAt: at(-31 * day) }], paid)).toBeNull();
    expect(pickTouch([{ id: 1, createdAt: at(-29 * day) }], paid)?.id).toBe(1);
  });
  it("returns null when there are none", () => {
    expect(pickTouch([], paid)).toBeNull();
  });
});