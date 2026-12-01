import {
  checkBankQuestion,
  checkMockSubjects,
  formatClock,
  mockPlan,
  parsePrices,
  parseQuestionLines,
  scoreAttempt,
  secondsLeft,
  subscriptionEnd,
  withinTime,
} from "./pastQuestions";

describe("past questions and mock exams", () => {
  it("plans mocks per exam body", () => {
    expect(mockPlan("jamb", 4)).toEqual({ perSubject: 40, total: 160, minutes: 120 });
    expect(mockPlan("waec", 1)).toEqual({ perSubject: 50, total: 50, minutes: 60 });
  });

  it("checks the subjects chosen for a mock", () => {
    expect(checkMockSubjects("jamb", ["English Language", "Biology", "Physics", "Chemistry"])).toBeNull();
    expect(checkMockSubjects("jamb", ["Biology", "Physics", "Chemistry", "Economics"])).toContain("English");
    expect(checkMockSubjects("jamb", ["English Language", "Biology", "Physics", "Chemistry", "Economics"])).toContain("at most 4");
    expect(checkMockSubjects("waec", ["Biology", "Physics"])).toContain("at most 1");
    expect(checkMockSubjects("waec", [])).not.toBeNull();
  });

  it("scores an attempt, by subject, with a JAMB total out of 400", () => {
    const qs = [
      { subject: "A", correctIndex: 0 },
      { subject: "A", correctIndex: 1 },
      { subject: "B", correctIndex: 2 },
      { subject: "C", correctIndex: 0 },
      { subject: "D", correctIndex: 3 },
    ];
    const s = scoreAttempt(qs, [0, 0, 2, null, 3], "jamb");
    expect(s.correct).toBe(3);
    expect(s.percent).toBe(60);
    expect(s.bySubject.find((x) => x.subject === "A")).toEqual({ subject: "A", correct: 1, total: 2, percent: 50 });
    expect(s.jambScore).toBe(Math.round(50 + 100 + 0 + 100));
    expect(scoreAttempt(qs, [], "waec").jambScore).toBeNull();
    expect(scoreAttempt([], [], "waec").percent).toBe(0);
  });

  it("works out the time left and accepts a little lateness", () => {
    const start = new Date("2026-11-05T10:00:00Z");
    expect(secondsLeft(start, 3600, new Date("2026-11-05T10:10:00Z"))).toBe(3000);
    expect(secondsLeft(start, 3600, new Date("2026-11-05T12:00:00Z"))).toBe(0);
    expect(secondsLeft(start, null)).toBeNull();
    expect(withinTime(start, 3600, new Date("2026-11-05T11:00:20Z"))).toBe(true);
    expect(withinTime(start, 3600, new Date("2026-11-05T11:01:00Z"))).toBe(false);
    expect(withinTime(start, null, new Date("2030-01-01T00:00:00Z"))).toBe(true);
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(65)).toBe("01:05");
  });

  it("adds subscription time on to what is left", () => {
    const now = new Date("2026-11-05T00:00:00Z");
    expect(subscriptionEnd(null, 1, now).toISOString().slice(0, 10)).toBe("2026-12-05");
    expect(subscriptionEnd("2026-11-20T00:00:00Z", 1, now).toISOString().slice(0, 10)).toBe("2026-12-20");
    expect(subscriptionEnd("2026-10-01T00:00:00Z", 3, now).toISOString().slice(0, 10)).toBe("2027-02-05");
  });

  it("reads saved prices and ignores bad ones", () => {
    expect(parsePrices(null)[1]).toBe(100_000);
    expect(parsePrices('{"1":150000,"3":"x","12":5}')).toEqual({ 1: 150_000, 3: 250_000, 12: 800_000 });
    expect(parsePrices("not json")[12]).toBe(800_000);
  });

  it("checks questions before they go in the bank", () => {
    const ok = { question: "What is 2 + 2?", options: ["3", "4", "5", "6"], correctIndex: 1, explanation: "Add them." };
    expect(checkBankQuestion(ok)).toBeNull();
    expect(checkBankQuestion({ ...ok, options: ["4", "4"] })).toContain("same");
    expect(checkBankQuestion({ ...ok, correctIndex: 7 })).toContain("correct");
    expect(checkBankQuestion({ ...ok, question: "?" })).toContain("short");
  });

  it("reads pasted question lines", () => {
    const text = [
      "What is 2 + 2? | 3 | 4 | 5 | 6 | B | Because 2 plus 2 is 4.",
      "Capital of Nigeria? | Lagos | Abuja | Kano | C",
      "bad line",
      "Pick one | only | B",
    ].join("\n");
    const r = parseQuestionLines(text);
    expect(r.questions.length).toBe(2);
    expect(r.questions[0].correctIndex).toBe(1);
    expect(r.questions[0].explanation).toBe("Because 2 plus 2 is 4.");
    expect(r.questions[1].options).toEqual(["Lagos", "Abuja", "Kano"]);
    expect(r.errors.length).toBe(2);
    expect(r.errors[0]).toContain("Line 3");
  });
});
