// File storage without R2: small files (profile pictures, chat photos, news pictures) are kept in Firestore instead.
// Used automatically when the R2 bucket binding FILES is not set up (R2 needs a card on file). It has the same shape as the R2 bucket,
// so nothing else in the app changes. Each file is cut into pieces of 600 KB (a Firestore document may hold about 1 MB) and
// stored as text (base64). The size limit is small on purpose; bigger files need R2.
import type { Firestore } from "./firestore";
import { sha256Hex } from "./crypto";
import type { R2Like } from "./context";

export const FALLBACK_MAX_BYTES = 3_000_000;
const CHUNK = 600_000;
const META = "storedFiles";
const PIECES = "storedFilePieces";

const toB64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (b64: string) => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

type Meta = { key: string; size: number; contentType: string; pieces: number };

export class FirestoreFiles implements R2Like {
  constructor(private fs: Firestore) {}

  private async id(key: string) { return (await sha256Hex(key)).slice(0, 40); }

  async put(key: string, value: ArrayBuffer | ReadableStream | string, opts?: { httpMetadata?: { contentType?: string } }) {
    const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(await new Response(value).arrayBuffer());
    if (bytes.byteLength > FALLBACK_MAX_BYTES) throw new Error("File is too big for the built-in storage (set up R2 for larger files)");
    const id = await this.id(key);
    const old = await this.fs.get<Meta>(`${META}/${id}`);
    const pieces = Math.max(1, Math.ceil(bytes.byteLength / CHUNK));
    const ops: Parameters<Firestore["commit"]>[0] = [];
    for (let i = 0; i < pieces; i++) ops.push({ type: "set", path: `${PIECES}/${id}_${i}`, data: { b64: toB64(bytes.subarray(i * CHUNK, (i + 1) * CHUNK)) } });
    for (let i = pieces; i < (old?.data.pieces ?? 0); i++) ops.push({ type: "delete", path: `${PIECES}/${id}_${i}` });
    ops.push({ type: "set", path: `${META}/${id}`, data: { key, size: bytes.byteLength, contentType: opts?.httpMetadata?.contentType ?? "application/octet-stream", pieces, updatedAt: new Date() } });
    await this.fs.commit(ops);
    return undefined;
  }

  private async load(key: string): Promise<{ meta: Meta; bytes: Uint8Array } | null> {
    const id = await this.id(key);
    const meta = await this.fs.get<Meta>(`${META}/${id}`);
    if (!meta) return null;
    const parts = await Promise.all(Array.from({ length: meta.data.pieces }, (_, i) => this.fs.get<{ b64: string }>(`${PIECES}/${id}_${i}`)));
    const out = new Uint8Array(meta.data.size);
    let at = 0;
    for (const p of parts) {
      if (!p) return null;
      const b = fromB64(p.data.b64);
      out.set(b, at);
      at += b.length;
    }
    return { meta: meta.data, bytes: out };
  }

  async get(key: string, opts?: { range?: { offset: number; length?: number } }) {
    const f = await this.load(key);
    if (!f) return null;
    const { offset, length } = opts?.range ?? { offset: 0, length: undefined };
    const slice = f.bytes.subarray(offset, length === undefined ? undefined : offset + length);
    return { body: new Blob([slice]).stream() as ReadableStream, size: f.meta.size, httpMetadata: { contentType: f.meta.contentType } };
  }

  async head(key: string) {
    const m = await this.fs.get<Meta>(`${META}/${await this.id(key)}`);
    return m ? { size: m.data.size, httpMetadata: { contentType: m.data.contentType } } : null;
  }

  async delete(key: string) {
    const id = await this.id(key);
    const m = await this.fs.get<Meta>(`${META}/${id}`);
    if (!m) return;
    const ops: Parameters<Firestore["commit"]>[0] = [{ type: "delete", path: `${META}/${id}` }];
    for (let i = 0; i < m.data.pieces; i++) ops.push({ type: "delete", path: `${PIECES}/${id}_${i}` });
    await this.fs.commit(ops);
  }
}
