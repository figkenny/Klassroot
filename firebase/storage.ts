// File storage on Cloudflare R2 (replaces @floot/storage). Same shape as before:
//   uploadSlot()      gives the browser a one-time address to PUT the file to (valid 15 minutes, size and type fixed)
//   getInfo()         does the file exist, and how big is it
//   signedPrivateUrl  a short-lived link to a private file
//   publicUrl()       the permanent link to a public file
// Files are stored under "public/<name>" or "private/<name>". The signing secret is JWT_SECRET.
import { hmacSha256Hex, timingSafeEqual } from "./crypto";
import type { Ctx, R2Like } from "./context";
import { FALLBACK_MAX_BYTES, FirestoreFiles } from "./firestoreFiles";
import { HttpError } from "../helpers/HttpError";

export type Visibility = "public" | "private";
const SLOT_MINUTES = 15;
// R2 when the bucket is set up; otherwise small files are kept in Firestore (see firestoreFiles.ts).
// Once R2 is on, new files go to R2, but files saved in Firestore before that are still read from there.
const withFallback = (r2: R2Like, old: R2Like): R2Like => ({
  put: (k, v, o) => r2.put(k, v, o),
  get: async (k, o) => (await r2.get(k, o)) ?? (await old.get(k, o)),
  head: async (k) => (await r2.head(k)) ?? (await old.head(k)),
  delete: async (k) => { await r2.delete(k); await old.delete(k); },
});
const bucket = (ctx: Ctx): R2Like => (ctx.env.FILES ? withFallback(ctx.env.FILES, new FirestoreFiles(ctx.fs)) : new FirestoreFiles(ctx.fs));
const objectKey = (v: Visibility, name: string) => `${v}/${name}`;
const q = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString();

export async function uploadSlot(ctx: Ctx, a: { visibility: Visibility; filename: string; contentType: string; sizeBytes: number }) {
  if (a.filename.includes("..")) return { ok: false as const };
  // without the R2 bucket only small files fit; say so plainly instead of a "try again" that can never work
  if (!ctx.env.FILES && a.sizeBytes > FALLBACK_MAX_BYTES) {
    throw new HttpError(413, `This file is ${(a.sizeBytes / 1_000_000).toFixed(1)} MB. For now Klassroot can only take files up to ${FALLBACK_MAX_BYTES / 1_000_000} MB. Please send a smaller file (a shorter video, or a compressed PDF).`);
  }
  const exp = Date.now() + SLOT_MINUTES * 60_000;
  const sig = await hmacSha256Hex(ctx.env.JWT_SECRET, `put|${a.visibility}|${a.filename}|${a.contentType}|${a.sizeBytes}|${exp}`);
  return { ok: true as const, presignedUrl: `/_api/files/put?${q({ v: a.visibility, k: a.filename, ct: a.contentType, s: a.sizeBytes, e: exp, sig })}`, headers: { "Content-Type": a.contentType } as Record<string, string> };
}

export async function getInfo(ctx: Ctx, a: { visibility: Visibility; filename: string }): Promise<{ ok: true; exists: boolean; sizeBytes: number }> {
  const h = await bucket(ctx).head(objectKey(a.visibility, a.filename));
  return { ok: true, exists: !!h, sizeBytes: h?.size ?? 0 };
}

export async function signedPrivateUrl(ctx: Ctx, filename: string, ttlSeconds: number): Promise<string> {
  const exp = Date.now() + ttlSeconds * 1000;
  const sig = await hmacSha256Hex(ctx.env.JWT_SECRET, `get|${filename}|${exp}`);
  return `/_api/files/get?${q({ k: filename, e: exp, sig })}`;
}

export const publicUrl = (filename: string) => `/_api/files/public/${filename.split("/").map(encodeURIComponent).join("/")}`;

export async function deleteFile(ctx: Ctx, a: { visibility: Visibility; filename: string }) {
  await bucket(ctx).delete(objectKey(a.visibility, a.filename));
}

// PUT /_api/files/put  (the browser sends the file here, using the slot from uploadSlot)
export async function handlePut(request: Request, ctx: Ctx): Promise<Response> {
  const u = new URL(request.url).searchParams;
  const [v, k, ct, s, e, sig] = ["v", "k", "ct", "s", "e", "sig"].map((n) => u.get(n) ?? "");
  const expected = await hmacSha256Hex(ctx.env.JWT_SECRET, `put|${v}|${k}|${ct}|${s}|${e}`);
  if (!timingSafeEqual(sig, expected) || Number(e) < Date.now() || (v !== "public" && v !== "private")) return new Response("Upload link is invalid or expired", { status: 403 });
  if ((request.headers.get("content-type") ?? "").split(";")[0] !== ct) return new Response("Wrong file type", { status: 400 });
  const body = await request.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > Number(s)) return new Response("File size does not match", { status: 400 });
  await bucket(ctx).put(objectKey(v, k), body, { httpMetadata: { contentType: ct } });
  return new Response(null, { status: 200 });
}

const serve = async (ctx: Ctx, key: string, request: Request, cache: string): Promise<Response> => {
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") ?? "");
  const opts = range ? { range: { offset: Number(range[1]), length: range[2] ? Number(range[2]) - Number(range[1]) + 1 : undefined } } : undefined;
  const o = await bucket(ctx).get(key, opts);
  if (!o || !o.body) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = { "Content-Type": o.httpMetadata?.contentType ?? "application/octet-stream", "Cache-Control": cache, "Accept-Ranges": "bytes" };
  if (range) headers["Content-Range"] = `bytes ${range[1]}-${range[2] || o.size - 1}/${o.size}`;
  return new Response(o.body, { status: range ? 206 : 200, headers });
};

// GET /_api/files/get  (private files, with a short-lived signed link)
export async function handleGetPrivate(request: Request, ctx: Ctx): Promise<Response> {
  const u = new URL(request.url).searchParams;
  const [k, e, sig] = ["k", "e", "sig"].map((n) => u.get(n) ?? "");
  if (!timingSafeEqual(sig, await hmacSha256Hex(ctx.env.JWT_SECRET, `get|${k}|${e}`)) || Number(e) < Date.now()) return new Response("Link is invalid or expired", { status: 403 });
  return serve(ctx, objectKey("private", k), request, "private, max-age=60");
}

// GET /_api/files/public/<name>
export async function handleGetPublic(request: Request, ctx: Ctx): Promise<Response> {
  const name = decodeURIComponent(new URL(request.url).pathname.slice("/_api/files/public/".length));
  if (!name || name.includes("..")) return new Response("Not found", { status: 404 });
  return serve(ctx, objectKey("public", name), request, "public, max-age=86400");
}

// The first few bytes of a stored file (used to check that a file really is the type it claims).
export async function readBytes(ctx: Ctx, a: { visibility: Visibility; filename: string }, count: number): Promise<Uint8Array | null> {
  const o = await bucket(ctx).get(objectKey(a.visibility, a.filename), { range: { offset: 0, length: count } });
  return o?.body ? new Uint8Array(await new Response(o.body).arrayBuffer()) : null;
}

// A whole stored file (used for small PDFs the app shows in its own viewer).
export async function readAll(ctx: Ctx, a: { visibility: Visibility; filename: string }): Promise<Uint8Array | null> {
  const o = await bucket(ctx).get(objectKey(a.visibility, a.filename));
  return o?.body ? new Uint8Array(await new Response(o.body).arrayBuffer()) : null;
}
