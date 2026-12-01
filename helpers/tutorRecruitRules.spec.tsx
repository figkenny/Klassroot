import { TUTOR_RECRUIT_BPS, parseRecruitBps, recruitCommissionKobo, recruitPercentLabel } from "./tutorRecruitRules";

describe("tutor recruit commission", () => {
  it("is 2 percent of what the tutor earns", () => {
    expect(TUTOR_RECRUIT_BPS).toBe(200);
    expect(recruitCommissionKobo(1_000_000)).toBe(20_000); // tutor earns ₦10,000 -> ₦200
    expect(recruitCommissionKobo(450_000)).toBe(9_000);
  });
  it("rounds down and never pays on nothing", () => {
    expect(recruitCommissionKobo(49)).toBe(0);
    expect(recruitCommissionKobo(50)).toBe(1);
    expect(recruitCommissionKobo(0)).toBe(0);
    expect(recruitCommissionKobo(-500)).toBe(0);
    expect(recruitCommissionKobo(1_000_000, 0)).toBe(0);
  });
  it("shows the percentage", () => {
    expect(recruitPercentLabel()).toBe("2%");
    expect(recruitPercentLabel(250)).toBe("2.5%");
  });
  it("uses 2 percent until the admin changes it, and keeps the setting inside 0 to 10 percent", () => {
    expect(parseRecruitBps(undefined)).toBe(200);
    expect(parseRecruitBps(null)).toBe(200);
    expect(parseRecruitBps("300")).toBe(300);
    expect(parseRecruitBps("0")).toBe(0);
    expect(parseRecruitBps("abc")).toBe(200);
    expect(parseRecruitBps("5000")).toBe(1000);
    expect(parseRecruitBps("-5")).toBe(0);
    expect(recruitCommissionKobo(1_000_000, parseRecruitBps("0"))).toBe(0);
    expect(recruitCommissionKobo(1_000_000, parseRecruitBps("300"))).toBe(30_000);
  });
});
