// Pure helpers for turning an AI model's text into safe, validated course content.
// (Shared by the server and the automated tests.) Nothing here trusts the model's output.

// Finds and parses the first JSON object/array in a model reply (models sometimes wrap it in text or code fences).
export const extractJson = (text: string): unknown => {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {
    // fall through
  }
  const cleaned = t.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // fall through
  }
  const starts = [cleaned.indexOf("{"), cleaned.indexOf("[")].filter((i) => i >= 0);
  if (starts.length === 0) return null;
  const start = Math.min(...starts);
  const open = cleaned[start];
  const close = open === "{" ? "}" : "]";
  const end = cleaned.lastIndexOf(close);
  if (end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
};

export type DraftQuestion = { question: string; options: string[]; correctIndex: number; explanation?: string };

const asString = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

// Keeps only well-formed multiple-choice questions (2 to 5 distinct options, a valid correct answer).
export const cleanQuestions = (raw: unknown, maxCount: number): DraftQuestion[] => {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { questions?: unknown }).questions)
      ? ((raw as { questions: unknown[] }).questions)
      : [];
  const out: DraftQuestion[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const q = item as { question?: unknown; options?: unknown; correctIndex?: unknown; explanation?: unknown };
    const question = asString(q.question, 400);
    if (question.length < 5 || seen.has(question.toLowerCase())) continue;
    if (!Array.isArray(q.options)) continue;
    const options = q.options.map((o) => asString(o, 200)).filter(Boolean);
    if (options.length < 2 || options.length > 5) continue;
    if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) continue;
    const correct = typeof q.correctIndex === "number" ? Math.trunc(q.correctIndex) : -1;
    if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) continue;
    seen.add(question.toLowerCase());
    const explanation = asString(q.explanation, 600);
    out.push(explanation ? { question, options, correctIndex: correct, explanation } : { question, options, correctIndex: correct });
    if (out.length >= maxCount) break;
  }
  return out;
};

// Models like to put the right answer first. Shuffle the options and keep track of the correct one.
export const shuffleOptions = (q: DraftQuestion, rand: () => number = Math.random): DraftQuestion => {
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const shuffled: DraftQuestion = { question: q.question, options: order.map((i) => q.options[i]), correctIndex: order.indexOf(q.correctIndex) };
  if (q.explanation) shuffled.explanation = q.explanation;
  return shuffled;
};

export type DraftLesson = { title: string; content: string };
export const cleanLesson = (raw: unknown): DraftLesson | null => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { title?: unknown; content?: unknown };
  const title = asString(r.title, 120);
  const content = asString(r.content, 8000);
  return title.length >= 3 && content.length >= 20 ? { title, content } : null;
};

export type OutlineItem = { title: string; summary: string };
export const cleanOutline = (raw: unknown, maxCount: number): OutlineItem[] => {
  const list =
    raw && typeof raw === "object" && Array.isArray((raw as { lessons?: unknown }).lessons)
      ? ((raw as { lessons: unknown[] }).lessons)
      : Array.isArray(raw)
        ? raw
        : [];
  const out: OutlineItem[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const title = asString((item as { title?: unknown }).title, 120);
    const summary = asString((item as { summary?: unknown }).summary, 300);
    if (title.length >= 3) out.push({ title, summary });
    if (out.length >= maxCount) break;
  }
  return out;
};

// ── Diagrams ────────────────────────────────────────────────────────────────
// The assistant never writes SVG/HTML. It describes a drawing as plain data (lines, circles, labels...) on a 400 x 300
// canvas; this cleaner keeps only known shapes with numbers clamped to the canvas and short plain-text labels, and the
// page draws them itself. So nothing the model says can inject markup or scripts.
export const DIAGRAM_W = 400;
export const DIAGRAM_H = 300;
// A colour is optional on every shape and only used by the admin's children's drawings (see cleanDiagram).
export const DIAGRAM_COLORS: Record<string, string> = {
  red: "#e53935", orange: "#fb8c00", yellow: "#fdd835", green: "#43a047", darkgreen: "#2e7d32", blue: "#1e88e5", skyblue: "#81d4fa",
  purple: "#8e24aa", pink: "#ec407a", brown: "#6d4c41", black: "#212121", gray: "#9e9e9e", white: "#ffffff", skin: "#f5c9a0",
};
type Colored = { color?: string };
export type DiagramItem = (
  | { t: "line"; x1: number; y1: number; x2: number; y2: number; dashed: boolean; arrow: boolean }
  | { t: "circle"; cx: number; cy: number; r: number; fill: boolean }
  | { t: "ellipse"; cx: number; cy: number; rx: number; ry: number; fill: boolean }
  | { t: "rect"; x: number; y: number; w: number; h: number; fill: boolean }
  | { t: "arc"; cx: number; cy: number; r: number; from: number; to: number }
  | { t: "polygon"; points: [number, number][]; fill: boolean }
  | { t: "path"; points: [number, number][] }
  | { t: "point"; x: number; y: number }
  | { t: "label"; x: number; y: number; text: string }
) &
  Colored;
export type Diagram = { title: string; items: DiagramItem[] };

const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null;
const pts = (v: unknown, max: number): [number, number][] | null => {
  if (!Array.isArray(v)) return null;
  const out: [number, number][] = [];
  for (const p of v.slice(0, max)) {
    if (!Array.isArray(p)) return null;
    const x = num(p[0], 0, DIAGRAM_W);
    const y = num(p[1], 0, DIAGRAM_H);
    if (x === null || y === null) return null;
    out.push([x, y]);
  }
  return out;
};

// rich = the admin's drawings for children: any object, colours, ellipses and rectangles, up to 160 shapes.
export const cleanDiagram = (raw: unknown, opts: { rich?: boolean } = {}): Diagram | null => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { title?: unknown; items?: unknown };
  if (!Array.isArray(r.items)) return null;
  const items: DiagramItem[] = [];
  for (const it of r.items.slice(0, opts.rich ? 160 : 80)) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const before = items.length;
    if (o.t === "line") {
      const x1 = num(o.x1, 0, DIAGRAM_W), y1 = num(o.y1, 0, DIAGRAM_H), x2 = num(o.x2, 0, DIAGRAM_W), y2 = num(o.y2, 0, DIAGRAM_H);
      if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) items.push({ t: "line", x1, y1, x2, y2, dashed: o.dashed === true, arrow: o.arrow === true });
    } else if (o.t === "circle") {
      const cx = num(o.cx, 0, DIAGRAM_W), cy = num(o.cy, 0, DIAGRAM_H), rr = num(o.r, 1, 300);
      if (cx !== null && cy !== null && rr !== null) items.push({ t: "circle", cx, cy, r: rr, fill: o.fill === true });
    } else if (o.t === "arc") {
      const cx = num(o.cx, 0, DIAGRAM_W), cy = num(o.cy, 0, DIAGRAM_H), rr = num(o.r, 1, 300), from = num(o.from, -720, 720), to = num(o.to, -720, 720);
      if (cx !== null && cy !== null && rr !== null && from !== null && to !== null) items.push({ t: "arc", cx, cy, r: rr, from, to });
    } else if (o.t === "polygon" || o.t === "path") {
      const p = pts(o.points, 200);
      if (p && p.length >= (o.t === "polygon" ? 3 : 2)) items.push(o.t === "polygon" ? { t: "polygon", points: p, fill: o.fill === true } : { t: "path", points: p });
    } else if (o.t === "point") {
      const x = num(o.x, 0, DIAGRAM_W), y = num(o.y, 0, DIAGRAM_H);
      if (x !== null && y !== null) items.push({ t: "point", x, y });
    } else if (o.t === "label") {
      const x = num(o.x, 0, DIAGRAM_W), y = num(o.y, 0, DIAGRAM_H);
      const text = asString(o.text, 40);
      if (x !== null && y !== null && text) items.push({ t: "label", x, y, text });
    } else if (opts.rich && o.t === "ellipse") {
      const cx = num(o.cx, 0, DIAGRAM_W), cy = num(o.cy, 0, DIAGRAM_H), rx = num(o.rx, 1, 300), ry = num(o.ry, 1, 300);
      if (cx !== null && cy !== null && rx !== null && ry !== null) items.push({ t: "ellipse", cx, cy, rx, ry, fill: o.fill === true });
    } else if (opts.rich && o.t === "rect") {
      const x = num(o.x, 0, DIAGRAM_W), y = num(o.y, 0, DIAGRAM_H), w = num(o.w, 1, DIAGRAM_W), h = num(o.h, 1, DIAGRAM_H);
      if (x !== null && y !== null && w !== null && h !== null) items.push({ t: "rect", x, y, w, h, fill: o.fill === true });
    }
    if (opts.rich && items.length > before && typeof o.color === "string" && Object.prototype.hasOwnProperty.call(DIAGRAM_COLORS, o.color)) items[items.length - 1].color = o.color;
  }
  if (items.length === 0) return null;
  return { title: asString(r.title, 80), items };
};

// Daily limits so one account can't run up the AI bill.
export const AI_DAILY_LIMIT = { tutor: 30, admin: 200 } as const;