// Pure rules shared by the classroom server code, the classroom pages and the automated tests.
import { stripLessonMarkup } from "./lessonFormat";

export const LESSON_KINDS = ["notes", "classwork", "test", "homework", "other"] as const;
export type LessonKind = (typeof LESSON_KINDS)[number];

export const LESSON_LABEL: Record<LessonKind, string> = {
  notes: "Lesson", // stored as "notes" so older posts and app versions keep working
  classwork: "Classwork",
  test: "Test",
  homework: "Homework",
  other: "Announcement",
};

// Classwork, tests and homework can be set as computer-based, auto-marked exams.
export const canHaveAssessment = (kind: string): boolean => kind === "classwork" || kind === "test" || kind === "homework";

export const asLessonKind = (v: string): LessonKind => ((LESSON_KINDS as readonly string[]).includes(v) ? (v as LessonKind) : "other");

export const MAX_QUESTIONS = 50;
export const MAX_TIME_LIMIT_MINUTES = 240;
// A submit that arrives later than this after the time limit is not marked (the answers are ignored).
export const SUBMIT_GRACE_SECONDS = 60;

export const GENERAL_TOPIC = "General";

// ── Learning order inside a topic ──────────────────────────────────────────
// Lesson first, then Classwork, then Test, then Homework. A student can only attempt a computer-based exam once the
// step before it (the nearest earlier step that exists in the same topic) is done: a lesson is done when it has been
// opened, an exam when it has been handed in.
export const LEARNING_ORDER = ["notes", "classwork", "test", "homework"] as const;
export type OrderPost = { id: number; kind: string; subject: string; topic: string; title: string };

const STEP_NAME: Record<string, string> = { notes: "lesson", classwork: "classwork", test: "test", homework: "homework" };

// Returns why `post` is locked for a student, or null when they may go ahead. `doneIds` = posts the student has finished.
export const lockReasonFor = (post: OrderPost, all: OrderPost[], doneIds: Set<number>): string | null => {
  const rank = (LEARNING_ORDER as readonly string[]).indexOf(post.kind);
  if (rank <= 0) return null;
  const sameTopic = all.filter((p) => p.subject === post.subject && p.topic === post.topic);
  for (let j = rank - 1; j >= 0; j--) {
    const step = sameTopic.filter((p) => p.kind === LEARNING_ORDER[j]);
    if (step.length === 0) continue;
    const undone = step.find((p) => !doneIds.has(p.id));
    if (!undone) return null;
    const name = STEP_NAME[LEARNING_ORDER[j]];
    return j === 0 ? `Read the lesson "${undone.title}" first.` : `Finish the ${name} "${undone.title}" first.`;
  }
  return null;
};

// Title shown for a post: its own title, or (for older posts) the first line of its text.
export const lessonTitle = (title: string | null, body: string): string => {
  const t = (title ?? "").trim();
  if (t) return t;
  const first = stripLessonMarkup(body).split("\n").find((l) => l.trim().length > 0)?.trim() ?? "Post";
  return first.length > 70 ? `${first.slice(0, 67)}…` : first;
};

export type MarkQuestion = { id: number; correctIndex: number; marks: number };
export type MarkedItem = { questionId: number; chosen: number | null; correct: boolean };

// Marks an attempt. `answers` maps a question id to the option the student chose. Anything missing or out of range
// is simply wrong. The server is the only place this runs for real results.
export const markAttempt = (
  questions: MarkQuestion[],
  answers: Record<string, unknown>
): { score: number; total: number; items: MarkedItem[] } => {
  let score = 0;
  let total = 0;
  const items: MarkedItem[] = [];
  for (const q of questions) {
    total += q.marks;
    const raw = answers[String(q.id)];
    const chosen = typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < 10 ? raw : null;
    const correct = chosen !== null && chosen === q.correctIndex;
    if (correct) score += q.marks;
    items.push({ questionId: q.id, chosen, correct });
  }
  return { score, total, items };
};

export const percentOf = (score: number, total: number): number => (total > 0 ? Math.round((score / total) * 100) : 0);

// ── Grouping for the classroom navigator ───────────────────────────────────
export type Navigable = { id: number; subject: string; topic: string; createdAt: string; kind?: string };
export type Group<T> = { key: string; label: string; items: T[]; children?: Group<T>[] };

// Notes and lessons always come first, then classwork, tests, homework and announcements; newest first inside each kind.
const kindRank = (kind: string | undefined): number => {
  const i = (LESSON_KINDS as readonly string[]).indexOf(kind ?? "other");
  return i === -1 ? LESSON_KINDS.length : i;
};
const byNewest = <T extends Navigable>(a: T, b: T) => kindRank(a.kind) - kindRank(b.kind) || b.createdAt.localeCompare(a.createdAt);

// Subject -> topic -> items (newest first inside a topic).
export const groupBySubject = <T extends Navigable>(items: T[]): Group<T>[] => {
  const subjects = new Map<string, Map<string, T[]>>();
  for (const it of items) {
    const topics = subjects.get(it.subject) ?? new Map<string, T[]>();
    topics.set(it.topic, [...(topics.get(it.topic) ?? []), it]);
    subjects.set(it.subject, topics);
  }
  return [...subjects.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([subject, topics]) => {
      const children = [...topics.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([topic, list]) => ({ key: `${subject}/${topic}`, label: topic, items: [...list].sort(byNewest) }));
      return { key: subject, label: subject, items: children.flatMap((c) => c.items), children };
    });
};

// Topic -> items.
export const groupByTopic = <T extends Navigable>(items: T[]): Group<T>[] => {
  const topics = new Map<string, T[]>();
  for (const it of items) topics.set(it.topic, [...(topics.get(it.topic) ?? []), it]);
  return [...topics.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([topic, list]) => ({ key: topic, label: topic, items: [...list].sort(byNewest) }));
};

// Month -> day -> items, newest first. `tz` is fixed to Nigeria time so the day does not depend on the device.
const WAT_OFFSET_MS = 60 * 60 * 1000;
const dayKey = (iso: string) => new Date(new Date(iso).getTime() + WAT_OFFSET_MS).toISOString().slice(0, 10);
export const groupByDate = <T extends Navigable>(items: T[]): Group<T>[] => {
  const months = new Map<string, Map<string, T[]>>();
  for (const it of [...items].sort(byNewest)) {
    const day = dayKey(it.createdAt);
    const month = day.slice(0, 7);
    const days = months.get(month) ?? new Map<string, T[]>();
    days.set(day, [...(days.get(day) ?? []), it]);
    months.set(month, days);
  }
  const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString([], { month: "long", year: "numeric", timeZone: "UTC" });
  const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return [...months.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, days]) => {
      const children = [...days.entries()]
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([day, list]) => ({ key: day, label: dayLabel(day), items: [...list].sort(byNewest) }));
      return { key: month, label: monthLabel(month), items: children.flatMap((c) => c.items), children };
    });
};
