import {
  CORRECT_INTERVAL_DAYS,
  DAY_MS,
  markAttempts,
  outcomeProgress,
  pdfBytesMatch,
  scheduleAfterMiss,
  scheduleAfterReview,
  validSampleLink,
} from "./studyRules";

const t0 = new Date("2026-11-03T10:00:00Z");
const after = (d: Date, ms: number) => d.getTime() - t0.getTime() === ms;

describe("spaced review", () => {
  it("a missed question first comes back after 1 day", () => {
    const s = scheduleAfterMiss(t0);
    expect(s.box).toBe(0);
    expect(after(s.dueAt, DAY_MS)).toBe(true);
    expect(s.mastered).toBe(false);
  });
  it("correct answers bring it back after longer and longer gaps, then it is mastered", () => {
    let box = 0;
    const gaps: number[] = [];
    for (let i = 0; i < CORRECT_INTERVAL_DAYS.length; i++) {
      const s = scheduleAfterReview(box, true, t0);
      expect(s.mastered).toBe(false);
      gaps.push((s.dueAt.getTime() - t0.getTime()) / DAY_MS);
      box = s.box;
    }
    expect(gaps).toEqual([3, 7, 14, 30]);
    const last = scheduleAfterReview(box, true, t0);
    expect(last.mastered).toBe(true);
  });
  it("a wrong answer sends it back to the start and it returns after 10 minutes, until answered correctly", () => {
    const s = scheduleAfterReview(3, false, t0);
    expect(s.box).toBe(0);
    expect(after(s.dueAt, 10 * 60_000)).toBe(true);
    expect(s.mastered).toBe(false);
    // and it can climb the ladder again afterwards
    expect(scheduleAfterReview(s.box, true, t0).box).toBe(1);
  });
});

describe("attempts: latest and best", () => {
  const at = (h: number) => new Date(t0.getTime() + h * 3600_000).toISOString();
  it("marks the latest and the best attempt separately", () => {
    const a = markAttempts([
      { id: 1, score: 3, total: 5, submittedAt: at(1) },
      { id: 2, score: 5, total: 5, submittedAt: at(2) },
      { id: 3, score: 4, total: 5, submittedAt: at(3) },
    ]);
    expect(a.find((x) => x.id === 3)?.isLatest).toBe(true);
    expect(a.find((x) => x.id === 2)?.isBest).toBe(true);
    expect(a.filter((x) => x.isLatest).length).toBe(1);
    expect(a.filter((x) => x.isBest).length).toBe(1);
    expect(a.find((x) => x.id === 1)?.isLatest).toBe(false);
  });
  it("one attempt is both latest and best, and unfinished attempts are ignored", () => {
    const a = markAttempts([
      { id: 1, score: 2, total: 4, submittedAt: at(1) },
      { id: 2, score: 0, total: 4, submittedAt: null },
    ]);
    expect(a[0].isLatest && a[0].isBest).toBe(true);
    expect(a[1].isLatest || a[1].isBest).toBe(false);
  });
  it("compares by percentage, so a different number of questions is fair", () => {
    const a = markAttempts([
      { id: 1, score: 8, total: 10, submittedAt: at(1) },
      { id: 2, score: 4, total: 4, submittedAt: at(2) },
    ]);
    expect(a.find((x) => x.isBest)?.id).toBe(2);
  });
  it("no attempts: nothing is marked", () => {
    expect(markAttempts([])).toEqual([]);
  });
});

describe("outcome progress", () => {
  it("measures progress through the linked lessons only", () => {
    const p = outcomeProgress([1, 2, 3, 4], new Set([1, 2]), new Map());
    expect(p).toEqual({ linked: 4, completed: 2, percent: 50, achieved: false });
  });
  it("is achieved when every linked lesson is done and every linked quiz is passed (70%)", () => {
    expect(outcomeProgress([1, 2], new Set([1, 2]), new Map([[1, 0.8]])).achieved).toBe(true);
    expect(outcomeProgress([1, 2], new Set([1, 2]), new Map([[1, 0.5]])).achieved).toBe(false);
    expect(outcomeProgress([1, 2], new Set([1, 2]), new Map([[1, 0]])).achieved).toBe(false); // quiz not taken
  });
  it("an outcome with no linked lessons shows no progress and is never achieved", () => {
    expect(outcomeProgress([], new Set([1, 2]), new Map())).toEqual({ linked: 0, completed: 0, percent: 0, achieved: false });
  });
});

describe("tutor samples", () => {
  it("accepts only public https links", () => {
    expect(validSampleLink("https://www.youtube.com/watch?v=abc")).toBe(true);
    expect(validSampleLink("https://example.com/lesson.pdf")).toBe(true);
    for (const bad of ["http://example.com", "javascript:alert(1)", "https://localhost/x", "https://127.0.0.1/x", "https://192.168.0.5/x", "https://user:pw@example.com", "https://intranet/x", "not a url", "https://x.local/a"]) {
      expect(validSampleLink(bad)).toBe(false);
    }
  });
  it("checks that a PDF really is a PDF", () => {
    expect(pdfBytesMatch(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBe(true);
    expect(pdfBytesMatch(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]))).toBe(false);
    expect(pdfBytesMatch(new Uint8Array([1, 2]))).toBe(false);
  });
});
