// Browser-side reading of a document a tutor imports into a draft: .txt, .md, .docx and .pdf become plain text.
// The text is cleaned with the same rules the backend applies again when the draft is saved.
import { docxXmlToText, fileExtension, importFileError, sanitizeDraftText } from "./draftRules";

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

// Finds one file inside a .docx (a zip) and unpacks it.
async function unzipEntry(buf: Uint8Array, wanted: string): Promise<string | null> {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66_000); i--) if (u32(buf, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a zip");
  let p = u32(buf, eocd + 16);
  for (let n = u16(buf, eocd + 10); n > 0 && u32(buf, p) === 0x02014b50; n--) {
    const method = u16(buf, p + 10), size = u32(buf, p + 20), nameLen = u16(buf, p + 28), extraLen = u16(buf, p + 30), commentLen = u16(buf, p + 32), local = u32(buf, p + 42);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    if (name === wanted) {
      const start = local + 30 + u16(buf, local + 26) + u16(buf, local + 28);
      const data = buf.subarray(start, start + size);
      if (method === 0) return new TextDecoder().decode(data);
      if (method !== 8) throw new Error("unsupported zip");
      const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new TextDecoder().decode(await new Response(stream).arrayBuffer());
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

async function pdfText(buf: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 100); i++) {
    const content = await (await pdf.getPage(i)).getTextContent();
    let line = "";
    for (const it of content.items as { str?: string; hasEOL?: boolean }[]) line += (it.str ?? "") + (it.hasEOL ? "\n" : " ");
    pages.push(line.replace(/[ \t]+\n/g, "\n"));
  }
  return pages.join("\n\n");
}

// Throws an Error with a message fit to show the tutor.
export async function readImportedFile(file: File): Promise<string> {
  const bad = importFileError(file);
  if (bad) throw new Error(bad);
  const ext = fileExtension(file.name);
  let text: string;
  try {
    if (ext === "txt" || ext === "md") text = sanitizeDraftText(await file.text());
    else if (ext === "docx") {
      const xml = await unzipEntry(new Uint8Array(await file.arrayBuffer()), "word/document.xml");
      if (xml === null) throw new Error("no document");
      text = docxXmlToText(xml);
    } else text = sanitizeDraftText(await pdfText(new Uint8Array(await file.arrayBuffer())));
  } catch {
    throw new Error(`We couldn't read "${file.name}". Check that it isn't damaged or password-protected, or copy the text and paste it instead.`);
  }
  if (!text) throw new Error(`No text was found in "${file.name}". A scanned PDF holds pictures, not text: copy and paste the words instead.`);
  return text;
}
