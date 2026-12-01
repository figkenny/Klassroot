import {
  APPOINTMENT_CODE_PATTERN,
  TUTOR_FEE_KOBO,
  canTeach,
  parseVerdict,
  precheckApplication,
  tutorBadge,
  tutorStage,
} from "./tutorRules";

describe("tutorBadge", () => {
  const b = { status: "approved", grandfathered: false, trainingPassedAt: null, feePaidAt: null };
  it("is blue while onboarding and green once the fee is paid", () => {
    expect(tutorBadge(null)).toBeNull();
    expect(tutorBadge({ ...b, status: "pending" })).toBeNull();
    expect(tutorBadge({ ...b, status: "rejected" })).toBeNull();
    expect(tutorBadge(b)).toBe("blue");
    expect(tutorBadge({ ...b, trainingPassedAt: "2026-01-01" })).toBe("blue");
    expect(tutorBadge({ ...b, trainingPassedAt: "2026-01-01", feePaidAt: "2026-01-02" })).toBe("green");
    expect(tutorBadge({ ...b, grandfathered: true })).toBe("green");
  });
});

const base = { status: "approved", grandfathered: false, trainingPassedAt: null, feePaidAt: null };

describe("tutorStage", () => {
  it("walks through every stage in order", () => {
    expect(tutorStage(null)).toBe("none");
    expect(tutorStage({ ...base, status: "pending" })).toBe("pending");
    expect(tutorStage({ ...base, status: "rejected" })).toBe("rejected");
    expect(tutorStage(base)).toBe("training");
    expect(tutorStage({ ...base, trainingPassedAt: new Date() })).toBe("fee");
    expect(tutorStage({ ...base, trainingPassedAt: new Date(), feePaidAt: new Date() })).toBe("active");
  });
  it("lets tutors approved before the rules existed keep teaching", () => {
    expect(tutorStage({ ...base, grandfathered: true })).toBe("active");
  });
  it("only an active tutor can teach, and paying the fee alone is not enough", () => {
    expect(canTeach(base)).toBe(false);
    expect(canTeach({ ...base, feePaidAt: new Date() })).toBe(false);
    expect(canTeach({ ...base, trainingPassedAt: new Date() })).toBe(false);
    expect(canTeach({ ...base, trainingPassedAt: new Date(), feePaidAt: new Date() })).toBe(true);
  });
  it("a pending or rejected application can never teach even if other fields are set", () => {
    expect(canTeach({ ...base, status: "pending", trainingPassedAt: new Date(), feePaidAt: new Date() })).toBe(false);
    expect(canTeach({ ...base, status: "rejected", trainingPassedAt: new Date(), feePaidAt: new Date() })).toBe(false);
  });
  it("the platform fee is exactly 5,000 naira in kobo", () => {
    expect(TUTOR_FEE_KOBO).toBe(500000);
  });
});

describe("precheckApplication", () => {
  const ok = { headline: "WAEC Maths tutor", bio: "I have taught secondary school mathematics for six years.", subjects: "Maths", experienceYears: 6, hasCv: true, previouslyRejected: false };
  it("passes a complete application", () => {
    expect(precheckApplication(ok)).toBeNull();
  });
  it("sends incomplete or previously rejected applications to a person", () => {
    expect(precheckApplication({ ...ok, hasCv: false })).toBeNull(); // the CV is optional
    expect(precheckApplication({ ...ok, previouslyRejected: true })).not.toBeNull();
    expect(precheckApplication({ ...ok, bio: "short" })).not.toBeNull();
    expect(precheckApplication({ ...ok, subjects: " " })).not.toBeNull();
    expect(precheckApplication({ ...ok, experienceYears: 99 })).not.toBeNull();
  });
});

describe("parseVerdict", () => {
  it("accepts a clear approval", () => {
    expect(parseVerdict('{"decision":"approve","reason":"Looks genuine"}')).toEqual({ decision: "approve", reason: "Looks genuine" });
    expect(parseVerdict('Here you go: {"decision":"approve","reason":"ok"} thanks').decision).toBe("approve");
  });
  it("treats everything else as a hand-over to an admin, never a rejection", () => {
    expect(parseVerdict('{"decision":"reject","reason":"no"}').decision).toBe("escalate");
    expect(parseVerdict("approve").decision).toBe("escalate");
    expect(parseVerdict("").decision).toBe("escalate");
    expect(parseVerdict("{not json}").decision).toBe("escalate");
    expect(parseVerdict('{"decision":"escalate","reason":"CV unclear"}')).toEqual({ decision: "escalate", reason: "CV unclear" });
  });
});

describe("appointment codes", () => {
  it("match the expected format", () => {
    expect(APPOINTMENT_CODE_PATTERN.test("KLR-TA-7K3M-QX9P")).toBe(true);
    expect(APPOINTMENT_CODE_PATTERN.test("KLR-TA-0O1I-QX9P")).toBe(false);
    expect(APPOINTMENT_CODE_PATTERN.test("JA-7K3M-QX9P-2WHD")).toBe(false);
  });
});
