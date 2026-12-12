import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

const id = z.coerce.number().int().positive();
export const listSchema = z.object({ classId: id, before: id.optional() });
export const messagesSchema = z.object({ classId: id, sessionId: id, before: id.optional() });
export const startSchema = z.object({ classId: id, title: z.string().trim().min(1).max(120) });
export const endSchema = z.object({ classId: id, sessionId: id });
export const sendSchema = endSchema.extend({ body: z.string().trim().min(1, "Write a message").max(2000, "That message is too long") });

export type LiveSession = { id: number; title: string; startedAt: string; endedAt: string | null };
export type LiveMessage = { id: number; body: string; createdAt: string; authorName: string; isTutor: boolean };
export type LivePage<T> = { items: T[]; nextBefore: number | null };

export const getLiveSessions = (classId: number, before?: number) =>
  apiCall<LivePage<LiveSession>>("GET", `class/live_sessions?classId=${classId}${before ? `&before=${before}` : ""}`);
export const getLiveMessages = (classId: number, sessionId: number, before?: number) =>
  apiCall<LivePage<LiveMessage>>("GET", `class/live_messages?classId=${classId}&sessionId=${sessionId}${before ? `&before=${before}` : ""}`);
export const startLiveSession = (body: z.infer<typeof startSchema>) =>
  apiCall<{ id: number }>("POST", "class/live_start", startSchema.parse(body));
export const endLiveSession = (body: z.infer<typeof endSchema>) =>
  apiCall<{ ok: true }>("POST", "class/live_end", endSchema.parse(body));
export const sendLiveMessage = (body: z.infer<typeof sendSchema>) =>
  apiCall<{ id: number }>("POST", "class/live_send", sendSchema.parse(body));
