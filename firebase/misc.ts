// Small member-facing features: notifications, news, and the services marketplace.
import { HttpError } from "../helpers/HttpError";
import { dueFromHours, formatHours } from "../helpers/jobRules";
import { asNewsCategory } from "../helpers/newsRules";
import { publicName } from "../helpers/publicName";
import { MAX_ACTIVE_SERVICES, splitServicePrice } from "../helpers/serviceRules";
import { getUsers } from "./aliases";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { InsufficientFundsError, applyLedger } from "./money";
import { notificationWrite } from "./notify";

type Actor = { id: number; role: string };
const iso = (d: Date) => new Date(d).toISOString();

// ---- notifications (users/{uid}/notifications/{id}; seq is the public id) ----
const PAGE = 20;
type NoteDoc = { seq: number; type: string; title: string; body: string; link: string | null; readAt: Date | null; createdAt: Date };
export async function listNotifications(ctx: Ctx, actor: Actor, input: { before?: number }) {
  const rows = await ctx.fs.query<NoteDoc>("notifications", { parent: `${C.users}/${actor.id}`, where: input.before ? [["seq", "<", input.before]] : [], orderBy: [["seq", "desc"]], limit: PAGE + 1 });
  const unread = await ctx.fs.aggregate("notifications", { parent: `${C.users}/${actor.id}`, where: [["readAt", "==", null]] }, [{ alias: "n", count: true }]);
  return {
    items: rows.slice(0, PAGE).map((d) => ({ id: d.data.seq, type: d.data.type, title: d.data.title, body: d.data.body, link: d.data.link, read: d.data.readAt !== null, createdAt: iso(d.data.createdAt) })),
    unread: unread.n,
    hasMore: rows.length > PAGE,
  };
}
export async function markNotificationsRead(ctx: Ctx, actor: Actor, input: { id?: number; all?: boolean }) {
  if (!input.all && !input.id) return { ok: true as const };
  // one filter only (works with the built-in indexes); the unread ones are picked out here
  const rows = await ctx.fs.query<NoteDoc>("notifications", { parent: `${C.users}/${actor.id}`, where: [input.all ? ["readAt", "==", null] : ["seq", "==", input.id]] as [string, "==", unknown][], limit: 400 });
  const now = new Date();
  const unread = rows.filter((d) => d.data.readAt === null);
  if (unread.length) await ctx.fs.commit(unread.map((d) => ({ type: "update" as const, path: d.path, data: { readAt: now } })));
  return { ok: true as const };
}

// ---- news (written by admins; members read the published ones) ----
type NewsDoc = { id: number; title: string; body: string; category: string; pinned: boolean; published: boolean; publishedAt: Date; imageUrl: string | null; videoUrl: string | null };
export async function listNews(ctx: Ctx, input: { before?: number; limit: number }) {
  const all = (await ctx.fs.query<NewsDoc>(C.newsPosts, { where: [["published", "==", true]], orderBy: [["id", "desc"]], limit: 400 })).map((d) => d.data).filter((p) => p.publishedAt.getTime() <= Date.now());
  const pool = input.before ? all.filter((p) => p.id < input.before! && !p.pinned) : [...all.filter((p) => p.pinned), ...all.filter((p) => !p.pinned)];
  const page = pool.slice(0, input.limit);
  return {
    items: page.map((r) => ({ id: r.id, title: r.title, body: r.body, category: asNewsCategory(r.category), pinned: r.pinned, publishedAt: iso(r.publishedAt), imageUrl: r.imageUrl, videoUrl: r.videoUrl })),
    hasMore: pool.length > input.limit,
  };
}

// ---- services: posting is free; hiring holds the price in escrow as an ordinary job ----
type ServiceDoc = { id: number; providerId: number; title: string; description: string; category: string; priceKobo: number; deliveryHours: number; active: boolean; createdAt: Date };
const servicePath = (id: number) => `${C.services}/${id}`;
const activeCount = async (ctx: Ctx, providerId: number) => (await ctx.fs.aggregate(C.services, { where: [["providerId", "==", providerId], ["active", "==", true]] }, [{ alias: "n", count: true }])).n;

export async function createService(ctx: Ctx, actor: { id: number }, input: { title: string; description: string; category: string; priceKobo: number; deliveryHours: number }) {
  if ((await activeCount(ctx, actor.id)) >= MAX_ACTIVE_SERVICES) throw new HttpError(429, `You can have up to ${MAX_ACTIVE_SERVICES} active services. Pause one first.`);
  return ctx.fs.transaction(async (tx) => {
    const id = await nextNumericId(tx, "services");
    tx.write({ type: "set", path: servicePath(id), mustNotExist: true, data: { id, providerId: actor.id, ...input, active: true, createdAt: new Date() } satisfies ServiceDoc });
    return { id };
  });
}

const SPAGE = 20;
export async function listServices(ctx: Ctx, actor: Actor, input: { scope?: "browse" | "mine"; category?: string; q?: string; page?: number }) {
  const mine = input.scope === "mine";
  let rows = (await ctx.fs.query<ServiceDoc>(C.services, { where: [mine ? ["providerId", "==", actor.id] : ["active", "==", true]], orderBy: [["id", "desc"]], limit: 500 })).map((d) => d.data);
  if (input.category) rows = rows.filter((s) => s.category === input.category);
  if (input.q) { const q = input.q.replace(/[%_\\]/g, "").toLowerCase(); rows = rows.filter((s) => s.title.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)); }
  const start = (input.page ?? 0) * SPAGE;
  const page = rows.slice(start, start + SPAGE);
  const users = await getUsers(ctx, page.map((s) => s.providerId));
  return {
    services: page.map((s) => { const u = users.get(s.providerId); return { id: s.id, title: s.title, description: s.description, category: s.category, priceKobo: s.priceKobo, deliveryHours: s.deliveryHours, active: s.active, providerId: s.providerId, providerName: u ? publicName(u, actor.role) : "Member", isMine: s.providerId === actor.id }; }),
    hasMore: rows.length > start + SPAGE,
  };
}

export async function actOnService(ctx: Ctx, actor: { id: number }, input: { serviceId: number; action: "pause" | "resume" | "hire" }) {
  const s = (await ctx.fs.get<ServiceDoc>(servicePath(input.serviceId)))?.data;
  if (!s) throw new HttpError(404, "Service not found");
  if (input.action === "pause" || input.action === "resume") {
    if (s.providerId !== actor.id) throw new HttpError(403, "This isn't your service.");
    if (input.action === "resume" && (await activeCount(ctx, actor.id)) >= MAX_ACTIVE_SERVICES) throw new HttpError(429, `You can have up to ${MAX_ACTIVE_SERVICES} active services.`);
    await ctx.fs.commit([{ type: "update", path: servicePath(s.id), data: { active: input.action === "resume" } }]);
    return { ok: true as const };
  }
  if (s.providerId === actor.id) throw new HttpError(400, "You can't hire your own service.");
  if (!s.active) throw new HttpError(409, "This service is paused right now.");
  const { feeKobo, workerKobo } = splitServicePrice(s.priceKobo);
  let jobId = 0;
  try {
    jobId = await ctx.fs.transaction(async (tx) => {
      const cur = (await tx.get<ServiceDoc>(servicePath(s.id)))!.data;
      if (!cur.active) throw new HttpError(409, "This service is paused right now.");
      const id = await nextNumericId(tx, "jobs");
      await applyLedger(tx, [{ userId: actor.id, kind: "job_escrow", amountKobo: -s.priceKobo, note: `Held for service: ${s.title}`.slice(0, 120) }]);
      const now = new Date();
      tx.write({ type: "set", path: `${C.jobs}/${id}`, mustNotExist: true, data: { id, posterId: actor.id, workerId: s.providerId, serviceId: s.id, title: s.title, description: s.description, category: s.category, priceKobo: s.priceKobo, neededBy: null, status: "assigned", agreedHours: s.deliveryHours, dueAt: dueFromHours(s.deliveryHours), feeKobo, workerKobo, fileKey: null, fileName: null, fileSize: null, submitNote: null, submittedAt: null, autoReleaseAt: null, revisions: 0, revisionNote: null, disputeBy: null, disputeReason: null, resolution: null, paidAt: null, createdAt: now, updatedAt: now } });
      tx.write(notificationWrite(s.providerId, { type: "job", title: "Someone hired your service", body: `"${s.title}" was hired. Deliver within ${formatHours(s.deliveryHours)}. The payment is already held safely by Klassroot.`, link: "/dashboard?tab=jobs" }));
      return id;
    });
  } catch (e) {
    if (e instanceof InsufficientFundsError) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
    throw e;
  }
  return { ok: true as const, jobId };
}
