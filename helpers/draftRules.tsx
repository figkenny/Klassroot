// Pure rules for manual drafts, shared by the draft screen, the backend and the tests.
// A draft is plain text in the lesson format (see lessonFormat.tsx: "## heading", "- bullet", "**bold**"), never HTML.
// Pasted HTML and imported documents are converted to that text, so a draft can't carry a script into a student's page.
import { MAX_LESSON_CHARS } from "./lessonFormat";

export const DRAFT_KINDS = ["lesson", "classwork", "test", "homework"] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];
export const DRAFT_LABEL: Record<DraftKind, string> = { lesson: "Lesson", classwork: "Classwork", test: "Test", homework: "Homework" };
// the post kind a draft becomes when it is published to the classroom
export const DRAFT_POST_KIND: Record<DraftKind, "notes" | "classwork" | "test" | "homework"> = { lesson: "notes", classwork: "classwork", test: "test", homework: "homework" };

export const MAX_DRAFT_CHARS = MAX_LESSON_CHARS;
export const MAX_DRAFT_TITLE = 120;
export const MAX_DRAFTS_PER_CLASS = 100;
export const IMPORT_EXTENSIONS = ["txt", "md", "docx", "pdf"] as const;
export type ImportExtension = (typeof IMPORT_EXTENSIONS)[number];
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
const decodeEntities = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

const tidy = (s: string): string =>
  s
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

// Applies a clean-up until it changes nothing, so pieces that join up after one pass (like "<scr<b>ipt>") are removed too.
const untilStable = (s: string, clean: (t: string) => string): string => {
  for (let i = 0; i < 10; i++) {
    const next = clean(s);
    if (next === s) return s;
    s = next;
  }
  return s.replace(/</g, "&lt;");
};

// Removes comments, script/style blocks and anything that looks like an HTML tag.
export const stripHtmlTags = (text: string): string =>
  untilStable(text, (t) =>
    t
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(script|style)[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<\/?[a-z!][^>]*>/gi, "")
  );

// Cleans text before it is saved: control characters and anything that looks like an HTML tag are removed.
export const sanitizeDraftText = (text: string): string =>
  tidy(
    stripHtmlTags(text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ""))
  );

// Turns pasted HTML (from Word, Google Docs, a web page) into lesson-format text: headings, bullets, bold and underline
// are kept; every other tag, script, style and attribute (onclick, javascript: links...) is dropped.
export const htmlToDraftText = (html: string): string => {
  const out = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|head|title|iframe|object|embed|svg|noscript)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\s*h[1-6]\b[^>]*>/gi, "\n\n## ")
    .replace(/<\s*\/\s*h[1-6]\s*>/gi, "\n\n")
    .replace(/<\s*li\b[^>]*>/gi, "\n- ")
    .replace(/<\s*\/\s*(p|div|tr|ul|ol|table|blockquote|section|article)\s*>/gi, "\n\n")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*\/?\s*(b|strong)\b[^>]*>/gi, "**")
    .replace(/<\s*\/?\s*u\b[^>]*>/gi, "__");
  return sanitizeDraftText(decodeEntities(stripHtmlTags(out)).replace(/\u00a0/g, " ").replace(/(\*\*|__)([ \t]*)\1/g, "$2"));
};

// Text inside a Word document's word/document.xml.
export const docxXmlToText = (xml: string): string =>
  sanitizeDraftText(
    decodeEntities(
      xml
        .replace(/<w:tab\s*\/>/g, "\t")
        .replace(/<w:(br|cr)\b[^>]*\/>/g, "\n")
        .replace(/<\/w:p>/g, "\n\n")
        .replace(/<[^>]*>/g, "")
    )
  );

export const fileExtension = (name: string): string => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

// Checks a file before it is read. Returns a clear message for the tutor, or null when the file is fine.
export const importFileError = (file: { name: string; size: number }): string | null => {
  const ext = fileExtension(file.name);
  if (ext === "doc") return "Old .doc files can't be read. Open it in Word and save it as .docx, then try again.";
  if (!(IMPORT_EXTENSIONS as readonly string[]).includes(ext)) return `That file type isn't supported. Choose a ${IMPORT_EXTENSIONS.map((e) => "." + e).join(", ")} file.`;
  if (file.size <= 0) return "That file is empty.";
  if (file.size > MAX_IMPORT_BYTES) return `That file is too large. The limit is ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`;
  return null;
};

// Joins imported text onto the draft, cut to the draft limit. `truncated` tells the tutor part of it was left out.
export const appendDraftText = (current: string, added: string): { text: string; truncated: boolean } => {
  const joined = current.trim() ? `${current.replace(/\s+$/, "")}\n\n${added}` : added;
  return joined.length > MAX_DRAFT_CHARS ? { text: joined.slice(0, MAX_DRAFT_CHARS), truncated: true } : { text: joined, truncated: false };
};
