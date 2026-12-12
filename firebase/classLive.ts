import { HttpError } from "../helpers/HttpError";
import { publicName } from "../helpers/publicName";
import type { LiveMessage, LivePage, LiveSession } from "../endpoints/class/live.schema";
import { getUsers } from "./aliases";
import { getClassAccess } from "./classBoard";
import type { Ctx } from "./context";
import { channels, publish } from "./realtime";

type Actor = { id: number; role: string };
type Room = { lastId: number; activeId: number | null };
type Session = { id: number; title: string; startedAt: Date; endedAt: Date | null; lastMessageId: number };
type Message = { id: number; authorId: number; body: string; createdAt: Date };
const roomPath = (classId: number) => `classLiveRooms/${classId}`;
const sessionPath = (classId: number, sessionId: number) => `${roomPath(classId)}/sessions/${sessionId}`;
const PAGE_SIZE = 50;

async function viewAccess(ctx: Ctx, actor: Actor, classId: number) {
  const access = await getClassAccess(ctx, classId, actor.id, actor.role);
  if (!access.canView) throw new HttpError(403, "Join this class to see its live sessions.");
  return access;
}

export async function listLiveSessions(ctx: Ctx, actor: Actor, classId: number, before?: number): Promise<LivePage<LiveSession>> {
  await viewAccess(ctx, actor, classId);
  const rows = await ctx.fs.query<Session>("sessions", { parent: roomPath(classId), where: before ? [["id", "<", before]] : [], orderBy: [["id", "desc"]], limit: PAGE_SIZE + 1 });
  const items = rows.slice(0, PAGE_SIZE).map(({ data: s }) => ({ id: s.id, title: s.title, startedAt: s.startedAt.toISOString(), endedAt: s.endedAt?.toISOString() ?? null }));
  return { items, nextBefore: rows.length > PAGE_SIZE ? items[items.length - 1].id : null };
}

export async function listLiveMessages(ctx: Ctx, actor: Actor, classId: number, sessionId: number, before?: number): Promise<LivePage<LiveMessage>> {
  const access = await viewAccess(ctx, actor, classId);
  const parent = sessionPath(classId, sessionId);
  if (!(await ctx.fs.get(parent))) throw new HttpError(404, "Live session not found.");
  const rows = await ctx.fs.query<Message>("messages", { parent, where: before ? [["id", "<", before]] : [], orderBy: [["id", "desc"]], limit: PAGE_SIZE + 1 });
  const page = rows.slice(0, PAGE_SIZE).map((r) => r.data);
  const users = await getUsers(ctx, page.map((m) => m.authorId));
  const items = page.map((m) => {
    const user = users.get(m.authorId);
    return { id: m.id, body: m.body, createdAt: m.createdAt.toISOString(), authorName: user ? publicName(user, actor.role) : "Member", isTutor: m.authorId === access.cls.tutorId };
  });
  return { items, nextBefore: rows.length > PAGE_SIZE ? items[items.length - 1].id : null };
}

export async function startLive(ctx: Ctx, actor: Actor, input: { classId: number; title: string }) {
  const a = await viewAccess(ctx, actor, input.classId);
  if (!a.isTutor) throw new HttpError(403, "Only the tutor can start a live class.");
  const id = await ctx.fs.transaction(async (tx) => {
    const room = (await tx.get<Room>(roomPath(input.classId)))?.data;
    if (room?.activeId) throw new HttpError(409, "End the current live class before starting another.");
    const id = (room?.lastId ?? 0) + 1;
    tx.write({ type: "set", path: roomPath(input.classId), data: { lastId: id, activeId: id } });
    tx.write({ type: "set", path: sessionPath(input.classId, id), mustNotExist: true, data: { id, title: input.title, startedAt: new Date(), endedAt: null, lastMessageId: 0 } satisfies Session });
    return id;
  });
  await publish(ctx, channels.classroom(input.classId), { kind: "live" });
  return { id };
}

export async function endLive(ctx: Ctx, actor: Actor, input: { classId: number; sessionId: number }) {
  const a = await viewAccess(ctx, actor, input.classId);
  if (!a.isTutor) throw new HttpError(403, "Only the tutor can end a live class.");
  await ctx.fs.transaction(async (tx) => {
    const room = (await tx.get<Room>(roomPath(input.classId)))?.data;
    const session = (await tx.get<Session>(sessionPath(input.classId, input.sessionId)))?.data;
    if (!room || room.activeId !== input.sessionId || !session || session.endedAt) throw new HttpError(409, "This live class has already ended.");
    tx.write({ type: "update", path: roomPath(input.classId), data: { activeId: null } });
    tx.write({ type: "update", path: sessionPath(input.classId, input.sessionId), data: { endedAt: new Date() } });
  });
  await publish(ctx, channels.classroom(input.classId), { kind: "live" });
  return { ok: true as const };
}

export async function sendLive(ctx: Ctx, actor: Actor, input: { classId: number; sessionId: number; body: string }) {
  const a = await viewAccess(ctx, actor, input.classId);
  if (!a.canComment) throw new HttpError(403, "Join this class to participate.");
  const parent = sessionPath(input.classId, input.sessionId);
  const id = await ctx.fs.transaction(async (tx) => {
    const session = (await tx.get<Session>(parent))?.data;
    if (!session) throw new HttpError(404, "Live session not found.");
    if (session.endedAt) throw new HttpError(409, "This live class has ended.");
    const ratePath = `${parent}/senders/${actor.id}`;
    const last = (await tx.get<{ sentAt: Date }>(ratePath))?.data;
    const now = new Date();
    if (last && now.getTime() - last.sentAt.getTime() < 1000) throw new HttpError(429, "Please wait a moment before sending another message.");
    const id = session.lastMessageId + 1;
    tx.write({ type: "update", path: parent, data: { lastMessageId: id } });
    tx.write({ type: "set", path: ratePath, data: { sentAt: now } });
    tx.write({ type: "set", path: `${parent}/messages/${id}`, mustNotExist: true, data: { id, authorId: actor.id, body: input.body, createdAt: now } satisfies Message });
    return id;
  });
  await publish(ctx, channels.classroom(input.classId), { kind: "live" });
  return { id };
}
