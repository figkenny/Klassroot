// Manual drafts: a verified tutor's private work-in-progress lesson, classwork, test or homework inside one of their classrooms.
// Only an approved tutor who teaches the classroom can see, change, publish or delete a draft; to everyone else a draft doesn't exist.
import { DRAFT_KINDS, DRAFT_POST_KIND, MAX_DRAFTS_PER_CLASS, MAX_DRAFT_CHARS, MAX_DRAFT_TITLE, sanitizeDraftText, type DraftKind } from "../helpers/draftRules";
import { HttpError } from "../helpers/HttpError";
import type { DraftItem } from "../endpoints/class/draft_list_GET.schema";
import { createPost } from "./classBoard";
import { classPath, type ClassDoc } from "./classes";
import { C } from "./collections";
import type { Ctx } from "./context";
import { nextNumericId } from "./counters";
import { isApprovedTutor } from "./tutorTraining";

type Actor = { id: number; role: string; displayName?: string; email?: string };
type DraftDoc = { id: number; classroomId: number; authorId: number; title: string; kind: DraftKind; content: string; status: "draft"; createdAt: Date; updatedAt: Date };
const draftPath = (id: number) => `${C.classDrafts}/${id}`;

const toItem = (d: DraftDoc): DraftItem => ({ id: d.id, title: d.title, kind: d.kind, content: d.content, status: "draft", createdAt: d.createdAt.toISOString(), updatedAt: d.updatedAt.toISOString() });

// The one gate for every draft action: a verified (approved) tutor who teaches this classroom. Admins and students are refused.
async function requireDraftAccess(ctx: Ctx, actor: Actor, classId: number) {
  if (actor.role === "admin" || !(await isApprovedTutor(ctx, actor.id))) throw new HttpError(403, "Drafts are only for verified tutors.");
  const cls = (await ctx.fs.get<ClassDoc>(classPath(classId)))?.data;
  if (!cls || cls.tutorId !== actor.id) throw new HttpError(403, "Drafts are only for tutors of this classroom.");
  return cls;
}
async function ownDraft(ctx: Ctx, actor: Actor, draftId: number) {
  const d = (await ctx.fs.get<DraftDoc>(draftPath(draftId)))?.data;
  if (!d || d.authorId !== actor.id) throw new HttpError(404, "Draft not found");
  await requireDraftAccess(ctx, actor, d.classroomId);
  return d;
}

export async function listDrafts(ctx: Ctx, actor: Actor, classId: number) {
  await requireDraftAccess(ctx, actor, classId);
  const rows = await ctx.fs.query<DraftDoc>(C.classDrafts, { where: [["classroomId", "==", classId], ["authorId", "==", actor.id]], limit: MAX_DRAFTS_PER_CLASS });
  return { drafts: rows.map((r) => r.data).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).map(toItem) };
}

export async function saveDraft(ctx: Ctx, actor: Actor, input: { classId: number; draftId?: number; title: string; kind: string; content: string }): Promise<DraftItem> {
  await requireDraftAccess(ctx, actor, input.classId);
  if (!(DRAFT_KINDS as readonly string[]).includes(input.kind)) throw new HttpError(400, "Choose lesson, classwork, test or homework.");
  const title = input.title.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/<\/?[a-z!][^>]*>/gi, "").trim().slice(0, MAX_DRAFT_TITLE);
  const content = sanitizeDraftText(input.content);
  if (content.length > MAX_DRAFT_CHARS) throw new HttpError(400, "That draft is too long.");
  const now = new Date();
  if (input.draftId) {
    const cur = await ownDraft(ctx, actor, input.draftId);
    if (cur.classroomId !== input.classId) throw new HttpError(404, "Draft not found");
    const next: DraftDoc = { ...cur, title, kind: input.kind as DraftKind, content, updatedAt: now };
    await ctx.fs.commit([{ type: "update", path: draftPath(cur.id), data: { title, kind: next.kind, content, updatedAt: now } }]);
    return toItem(next);
  }
  const have = await ctx.fs.aggregate(C.classDrafts, { where: [["classroomId", "==", input.classId], ["authorId", "==", actor.id]] }, [{ alias: "n", count: true }]);
  if (have.n >= MAX_DRAFTS_PER_CLASS) throw new HttpError(400, `You can keep up to ${MAX_DRAFTS_PER_CLASS} drafts in a classroom. Delete some you no longer need.`);
  return ctx.fs.transaction(async (tx) => {
    const id = await nextNumericId(tx, "classDrafts");
    const doc: DraftDoc = { id, classroomId: input.classId, authorId: actor.id, title, kind: input.kind as DraftKind, content, status: "draft", createdAt: now, updatedAt: now };
    tx.write({ type: "set", path: draftPath(id), mustNotExist: true, data: doc });
    return toItem(doc);
  });
}

export async function deleteDraft(ctx: Ctx, actor: Actor, draftId: number) {
  const d = await ownDraft(ctx, actor, draftId);
  await ctx.fs.commit([{ type: "delete", path: draftPath(d.id) }]);
  return { ok: true as const };
}

// Posts the draft to the classroom as a real lesson / classwork / test / homework (students are told), then removes the draft.
export async function publishDraft(ctx: Ctx, actor: Actor, draftId: number) {
  const d = await ownDraft(ctx, actor, draftId);
  if (!d.title.trim()) throw new HttpError(400, "Give the draft a title before posting it.");
  if (!d.content.trim()) throw new HttpError(400, "Write something in the draft before posting it.");
  const { id } = await createPost(ctx, actor, { classId: d.classroomId, kind: DRAFT_POST_KIND[d.kind], title: d.title, body: d.content });
  await ctx.fs.commit([{ type: "delete", path: draftPath(d.id) }]);
  return { postId: id };
}
