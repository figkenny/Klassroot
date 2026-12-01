import { groupByDate, groupBySubject, groupByTopic, lessonTitle, markAttempt, percentOf } from "./classroomLessons";

describe("computer-based marking", () => {
  const qs = [
    { id: 1, correctIndex: 2, marks: 1 },
    { id: 2, correctIndex: 0, marks: 3 },
    { id: 3, correctIndex: 1, marks: 1 },
  ];
  it("adds up the marks of correct answers", () => {
    const r = markAttempt(qs, { "1": 2, "2": 0, "3": 3 });
    expect(r.score).toBe(4);
    expect(r.total).toBe(5);
    expect(r.items.map((i) => i.correct)).toEqual([true, true, false]);
    expect(percentOf(r.score, r.total)).toBe(80);
  });
  it("counts unanswered and forged answers as wrong", () => {
    const r = markAttempt(qs, { "1": "2", "2": -1, "3": 99, "7": 0 });
    expect(r.score).toBe(0);
    expect(r.items.every((i) => i.chosen === null)).toBe(true);
  });
  it("never puts the answer key in the marked items", () => {
    const r = markAttempt(qs, {});
    for (const i of r.items) expect(Object.keys(i).sort()).toEqual(["chosen", "correct", "questionId"]);
  });
});

describe("classroom navigator", () => {
  const items = [
    { id: 1, subject: "Maths", topic: "Algebra", createdAt: "2026-11-02T10:00:00Z" },
    { id: 2, subject: "Maths", topic: "Geometry", createdAt: "2026-11-04T10:00:00Z" },
    { id: 3, subject: "English", topic: "Algebra", createdAt: "2026-10-30T23:30:00Z" },
    { id: 4, subject: "Maths", topic: "Algebra", createdAt: "2026-11-05T09:00:00Z" },
  ];
  it("groups by subject then topic, newest first", () => {
    const g = groupBySubject(items);
    expect(g.map((x) => x.label)).toEqual(["English", "Maths"]);
    const maths = g[1].children!;
    expect(maths.map((c) => c.label)).toEqual(["Algebra", "Geometry"]);
    expect(maths[0].items.map((i) => i.id)).toEqual([4, 1]);
  });
  it("groups by topic across subjects", () => {
    const g = groupByTopic(items);
    expect(g.map((x) => x.label)).toEqual(["Algebra", "Geometry"]);
    expect(g[0].items.map((i) => i.id)).toEqual([4, 1, 3]);
  });
  it("groups by month and day in Nigeria time, newest first", () => {
    const g = groupByDate(items);
    expect(g.length).toBe(2);
    expect(g[0].children!.map((d) => d.items[0].id)).toEqual([4, 2, 1]);
    // 23:30 UTC on 30 Oct is already 31 Oct in Nigeria
    expect(g[1].children![0].key).toBe("2026-10-31");
  });
  it("puts notes above classwork, tests, homework and announcements", () => {
    const mixed = [
      { id: 1, kind: "homework", subject: "Maths", topic: "Algebra", createdAt: "2026-11-05T12:00:00Z" },
      { id: 2, kind: "other", subject: "Maths", topic: "Algebra", createdAt: "2026-11-05T11:00:00Z" },
      { id: 3, kind: "test", subject: "Maths", topic: "Algebra", createdAt: "2026-11-05T10:00:00Z" },
      { id: 4, kind: "notes", subject: "Maths", topic: "Algebra", createdAt: "2026-11-05T08:00:00Z" },
      { id: 5, kind: "classwork", subject: "Maths", topic: "Algebra", createdAt: "2026-11-05T09:00:00Z" },
      { id: 6, kind: "notes", subject: "Maths", topic: "Algebra", createdAt: "2026-11-05T07:00:00Z" },
    ];
    const ids = (g: { items: { id: number }[] }) => g.items.map((i) => i.id);
    expect(ids(groupByTopic(mixed)[0])).toEqual([4, 6, 5, 3, 1, 2]);
    expect(groupByDate(mixed)[0].children![0].items.map((i) => i.id)).toEqual([4, 6, 5, 3, 1, 2]);
  });
  it("falls back to the first line for old posts without a title", () => {
    expect(lessonTitle(null, "\nHomework for Friday\nDo page 3")).toBe("Homework for Friday");
    expect(lessonTitle("  Quiz 1 ", "x")).toBe("Quiz 1");
  });
});
