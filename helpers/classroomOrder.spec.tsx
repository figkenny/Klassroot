import { lockReasonFor, type OrderPost } from "./classroomLessons";

const p = (id: number, kind: string, topic = "Algebra"): OrderPost => ({ id, kind, subject: "Maths", topic, title: `${kind} ${id}` });

describe("learning order: lesson, classwork, test, homework", () => {
  const all = [p(1, "notes"), p(2, "classwork"), p(3, "test"), p(4, "homework")];

  it("lessons and announcements are never locked", () => {
    expect(lockReasonFor(all[0], all, new Set())).toBeNull();
    expect(lockReasonFor(p(9, "other"), all, new Set())).toBeNull();
  });
  it("classwork needs the lesson to be read first", () => {
    expect(lockReasonFor(all[1], all, new Set())).toContain("Read the lesson");
    expect(lockReasonFor(all[1], all, new Set([1]))).toBeNull();
  });
  it("a test needs the classwork, and homework needs the test", () => {
    expect(lockReasonFor(all[2], all, new Set([1]))).toContain("classwork");
    expect(lockReasonFor(all[2], all, new Set([1, 2]))).toBeNull();
    expect(lockReasonFor(all[3], all, new Set([1, 2]))).toContain("test");
    expect(lockReasonFor(all[3], all, new Set([1, 2, 3]))).toBeNull();
  });
  it("skips a step that does not exist in the topic", () => {
    const noWork = [p(1, "notes"), p(3, "test")];
    expect(lockReasonFor(noWork[1], noWork, new Set())).toContain("Read the lesson");
    expect(lockReasonFor(noWork[1], noWork, new Set([1]))).toBeNull();
  });
  it("only looks inside the same topic", () => {
    const mixed = [p(1, "notes", "Geometry"), p(2, "classwork", "Algebra")];
    expect(lockReasonFor(mixed[1], mixed, new Set())).toBeNull();
  });
  it("every post of the earlier step must be done", () => {
    const two = [p(1, "notes"), p(5, "notes"), p(2, "classwork")];
    expect(lockReasonFor(two[2], two, new Set([1]))).toContain("notes 5");
  });
});
