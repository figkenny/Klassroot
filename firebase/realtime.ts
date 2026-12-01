// Live pushes: "something changed" messages (a new post on a class board, a new chat message) and who is online.
// The browser keeps one WebSocket open to the Worker (/_realtime/ws). The Worker checks the sign-in token and hands the socket
// to ONE Durable Object (worker/realtimeHub.ts), which keeps the list of listeners and passes messages on.
// Everything here is best effort: if the hub is missing or down, the app still works and screens refresh when they next load.
import { HttpError } from "../helpers/HttpError";
import { C } from "./collections";
import type { Ctx } from "./context";
import { hmacSha256Hex, timingSafeEqual } from "./crypto";

export const channels = {
  classroom: (id: number | string) => `classroom:${id}`,
  user: (id: number | string) => `user:${id}`,
  presenceIn: (id: number | string) => `__presence_in:${id}`,
  presenceOf: (id: number | string) => `__presence_of:${id}`,
};

// The part of a Durable Object namespace the app uses (so tests can use a stand-in).
export type HubNamespace = { idFromName(name: string): unknown; get(id: unknown): { fetch(r: Request): Promise<Response> } };
export const hubStub = (env: { REALTIME?: HubNamespace }) => (env.REALTIME ? env.REALTIME.get(env.REALTIME.idFromName("hub")) : null);

export async function publish(ctx: Ctx, channel: string, payload: unknown): Promise<void> {
  const hub = hubStub(ctx.env);
  if (!hub) return;
  try {
    await hub.fetch(new Request("https://hub/publish", { method: "POST", body: JSON.stringify({ channel, data: payload }) }));
  } catch (e) {
    console.error("realtime publish failed", e);
  }
}

// ---- sign-in token for the socket: base64url(json) + "." + hmac. Only the Worker can make or check one.
export type RealtimeAuth = { userId: string; channels: string[]; exp: number };
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
export async function signRealtimeToken(secret: string, auth: RealtimeAuth): Promise<string> {
  const body = b64(JSON.stringify(auth));
  return `${body}.${await hmacSha256Hex(secret, `realtime:${body}`)}`;
}
export async function verifyRealtimeToken(secret: string, token: string, now = Date.now()): Promise<RealtimeAuth | null> {
  const [body, sig] = token.split(".");
  if (!body || !sig || !timingSafeEqual(sig, await hmacSha256Hex(secret, `realtime:${body}`))) return null;
  try {
    const a = JSON.parse(unb64(body)) as RealtimeAuth;
    return a && typeof a.userId === "string" && Array.isArray(a.channels) && a.exp * 1000 > now ? a : null;
  } catch {
    return null;
  }
}

// What a person may listen to: their own inbox, the online roster, and each class they teach or have joined. Nothing else.
export async function channelsFor(ctx: Ctx, userId: number): Promise<string[]> {
  const [teaching, joined] = await Promise.all([
    ctx.fs.query<{ id: number }>(C.classrooms, { where: [["tutorId", "==", userId]], limit: 100 }),
    ctx.fs.query<{ classroomId: number }>(C.classEnrollments, { where: [["studentId", "==", userId]], limit: 100 }),
  ]);
  const classIds = Array.from(new Set([...teaching.map((t) => t.data.id), ...joined.map((j) => j.data.classroomId)]));
  return [
    channels.user(userId), "__presence_in:online", "__presence_of:online",
    ...classIds.map((id) => channels.classroom(id)),
    ...classIds.slice(0, 40).flatMap((id) => [channels.presenceIn(id), channels.presenceOf(id)]),
  ];
}

export async function realtimeToken(ctx: Ctx, actor: { id: number }, request: Request) {
  const list = await channelsFor(ctx, actor.id);
  const token = await signRealtimeToken(ctx.env.JWT_SECRET, { userId: String(actor.id), channels: list, exp: Math.floor(Date.now() / 1000) + 3600 });
  const u = new URL(request.url);
  return { token, wssEndpoint: `${u.protocol === "http:" ? "ws" : "wss"}://${u.host}/_realtime/ws`, userId: String(actor.id) };
}

// When people were last connected, for the people on a roster the asker is allowed to see.
export async function realtimeLastSeen(ctx: Ctx, actor: { id: number }, input: { channel: string; userIds: string[] }) {
  const base = input.channel.replace(/^__presence(_in|_of|_batch_of)?:/, "");
  const granted = await channelsFor(ctx, actor.id);
  if (!granted.some((g) => g.replace(/^__presence(_in|_of|_batch_of)?:/, "") === base && g.startsWith("__presence"))) throw new HttpError(403, "You can't see this list.");
  const hub = hubStub(ctx.env);
  if (!hub) return { lastSeen: {} as Record<string, number> };
  const res = await hub.fetch(new Request("https://hub/lastseen", { method: "POST", body: JSON.stringify({ base, userIds: input.userIds.slice(0, 200) }) }));
  return (await res.json()) as { lastSeen: Record<string, number> };
}
