import { canRefundOverdue, dueFromHours, formatHours, jobFileBytesMatch, jobFileTypeOf, splitJobPrice, autoReleaseAt } from "./jobRules";

describe("jobRules", () => {
  it("splits the price so fee plus worker share equals the price", () => {
    for (const p of [50_000, 123_457, 5_000_000]) {
      const s = splitJobPrice(p);
      expect(s.feeKobo + s.workerKobo).toBe(p);
      expect(s.workerKobo).toBeGreaterThan(0);
    }
  });
  it("knows which files are allowed", () => {
    expect(jobFileTypeOf("My Work.DOCX")).toBe("docx");
    expect(jobFileTypeOf("virus.exe")).toBeNull();
    expect(jobFileTypeOf("noextension")).toBeNull();
  });
  it("checks the first bytes", () => {
    expect(jobFileBytesMatch("pdf", new Uint8Array([0x25, 0x50, 0x44, 0x46, 1]))).toBe(true);
    expect(jobFileBytesMatch("docx", new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe(false);
    expect(jobFileBytesMatch("docx", new Uint8Array([0x50, 0x4b, 3, 4]))).toBe(true);
    expect(jobFileBytesMatch("txt", new Uint8Array([]))).toBe(true);
  });
  it("lets the poster reclaim the money only after deadline plus grace", () => {
    const due = new Date("2026-01-01T00:00:00Z");
    expect(canRefundOverdue({ status: "assigned", dueAt: due }, new Date("2026-01-01T12:00:00Z"))).toBe(false);
    expect(canRefundOverdue({ status: "assigned", dueAt: due }, new Date("2026-01-02T01:00:00Z"))).toBe(true);
    expect(canRefundOverdue({ status: "submitted", dueAt: due }, new Date("2026-02-01T00:00:00Z"))).toBe(false);
  });
  it("works out deadlines and labels", () => {
    expect(dueFromHours(5, new Date("2026-01-01T00:00:00Z")).toISOString()).toBe("2026-01-01T05:00:00.000Z");
    expect(autoReleaseAt(new Date("2026-01-01T00:00:00Z")).toISOString()).toBe("2026-01-04T00:00:00.000Z");
    expect(formatHours(1)).toBe("1 hour");
    expect(formatHours(48)).toBe("2 days");
  });
});
