import { accountState, blockedMessage, untilFromDays, validSuspensionEnd } from "./accountStatus";

describe("account status", () => {
  const now = new Date("2026-11-05T12:00:00Z");
  it("is active with no restriction or after a suspension ends", () => {
    expect(accountState({ suspendedUntil: null, removedAt: null }, now)).toBe("active");
    expect(accountState({ suspendedUntil: "2026-11-04T12:00:00Z", removedAt: null }, now)).toBe("active");
  });
  it("is suspended until the end time passes", () => {
    expect(accountState({ suspendedUntil: untilFromDays(3, now), removedAt: null }, now)).toBe("suspended");
  });
  it("removal wins over everything", () => {
    expect(accountState({ suspendedUntil: untilFromDays(3, now), removedAt: "2026-11-01T00:00:00Z" }, now)).toBe("removed");
  });
  it("only accepts a future end within two years", () => {
    expect(validSuspensionEnd(new Date(now.getTime() - 1000), now)).toBe(false);
    expect(validSuspensionEnd(untilFromDays(7, now), now)).toBe(true);
    expect(validSuspensionEnd(untilFromDays(800, now), now)).toBe(false);
  });
  it("explains the block, with the reason", () => {
    const m = blockedMessage({ suspendedUntil: untilFromDays(2, now), removedAt: null, suspensionReason: "Spam in class chat" }, now);
    expect(m).toContain("suspended until");
    expect(m).toContain("Spam in class chat");
    expect(blockedMessage({ suspendedUntil: null, removedAt: null }, now)).toBeNull();
    expect(blockedMessage({ suspendedUntil: null, removedAt: now }, now)).toContain("permanently removed");
  });
});
