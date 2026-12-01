// Pure rules for lesson formatting, shared by the Tutor Assistant, the composer, the lesson page and the tests.
// Tutors (and the Tutor Assistant) write simple marks and the page turns them into good formatting:
//   ## Topic heading        a topic or section heading, shown bold and underlined
//   blank line              starts a new paragraph
//   - item  or  * item      a bullet point
//   1. item                 a numbered step
//   **word**                bold
//   __word__                underlined
// Anything else is shown exactly as typed, so older plain-text posts look the same as before.
export const MAX_LESSON_CHARS = 6000;
// The Tutor Assistant writes every lesson at least this long.
export const MIN_LESSON_WORDS = 500;

// Counts the words a reader sees (marks such as ## and ** are not words).
export const countWords = (text: string): number =>
  stripLessonMarkup(text)
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export type Span = { text: string; bold?: boolean; underline?: boolean };
export type Block =
  | { type: "heading"; spans: Span[] }
  | { type: "p"; lines: Span[][] }
  | { type: "ul" | "ol"; items: Span[][] };

const PAIR = /(\*\*|__)(\S(?:.*?\S)?)\1/;

export const parseInline = (s: string, style: { bold?: boolean; underline?: boolean } = {}): Span[] => {
  const out: Span[] = [];
  let rest = s;
  for (;;) {
    const m = PAIR.exec(rest);
    if (!m) {
      if (rest) out.push({ text: rest, ...style });
      break;
    }
    if (m.index > 0) out.push({ text: rest.slice(0, m.index), ...style });
    out.push(...parseInline(m[2], { ...style, [m[1] === "**" ? "bold" : "underline"]: true }));
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
};

export const parseLessonText = (text: string): Block[] => {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { type: "ul" | "ol"; items: Span[][] } | null = null;
  const flushPara = () => {
    if (para.length) blocks.push({ type: "p", lines: para.map((l) => parseInline(l)) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const t = raw.trim();
    if (!t) {
      flushPara();
      flushList();
      continue;
    }
    const h = /^#{1,3}\s+(.+)$/.exec(t);
    if (h) {
      flushPara();
      flushList();
      blocks.push({ type: "heading", spans: parseInline(h[1].replace(/\s*#+$/, ""), { bold: true, underline: true }) });
      continue;
    }
    const ul = /^[-*•]\s+(.+)$/.exec(t);
    const ol = /^\d+[.)]\s+(.+)$/.exec(t);
    if (ul || ol) {
      flushPara();
      const type = ul ? "ul" : "ol";
      if (list && list.type !== type) flushList();
      if (!list) list = { type, items: [] };
      list.items.push(parseInline((ul ?? ol)![1]));
      continue;
    }
    flushList();
    para.push(t);
  }
  flushPara();
  flushList();
  return blocks;
};

// The words only, with no marks: used for list snippets, notifications and titles.
export const stripLessonMarkup = (text: string): string =>
  text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) =>
      l
        .trim()
        .replace(/^#{1,3}\s+/, "")
        .replace(/^[-*•]\s+/, "")
        .replace(/^\d+[.)]\s+/, "")
        .replace(/(\*\*|__)(\S(?:.*?\S)?)\1/g, "$2")
    )
    .join("\n");

// ── Editor helpers (the composer's formatting buttons) ──────────────────────
export type Edit = { text: string; selStart: number; selEnd: number };

// Wraps the selected words in a mark (e.g. "**"); with nothing selected it inserts a placeholder word.
export const wrapSelection = (text: string, start: number, end: number, mark: string, placeholder = "text"): Edit => {
  const chosen = text.slice(start, end);
  const inner = chosen || placeholder;
  const next = text.slice(0, start) + mark + inner + mark + text.slice(end);
  return { text: next, selStart: start + mark.length, selEnd: start + mark.length + inner.length };
};

// Puts a heading / bullet / number at the start of every line the selection touches.
export const prefixLines = (text: string, start: number, end: number, kind: "heading" | "ul" | "ol"): Edit => {
  const from = text.lastIndexOf("\n", Math.max(0, start) - 1) + 1;
  const nl = text.indexOf("\n", end);
  const to = nl === -1 ? text.length : nl;
  const block = text.slice(from, to);
  let n = 0;
  const lines = block.split("\n").map((line) => {
    const clean = line.replace(/^(#{1,3}\s+|[-*•]\s+|\d+[.)]\s+)/, "");
    if (!clean.trim()) return clean;
    n += 1;
    return (kind === "heading" ? "## " : kind === "ul" ? "- " : `${n}. `) + clean;
  });
  const replaced = lines.join("\n");
  const next = text.slice(0, from) + replaced + text.slice(to);
  return { text: next, selStart: from, selEnd: from + replaced.length };
};
