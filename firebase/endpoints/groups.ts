import superjson from "superjson";
import { schema as createSchema } from "../../endpoints/group/create_POST.schema";
import { schema as detailSchema } from "../../endpoints/group/detail_GET.schema";
import { schema as joinSchema } from "../../endpoints/group/join_POST.schema";
import { schema as previewSchema } from "../../endpoints/group/join_preview_GET.schema";
import { schema as linkSchema } from "../../endpoints/group/link_POST.schema";
import { schema as membersSchema } from "../../endpoints/group/members_POST.schema";
import { schema as messageSchema } from "../../endpoints/group/message_POST.schema";
import { schema as reactSchema } from "../../endpoints/group/react_POST.schema";
import { schema as sendSchema } from "../../endpoints/group/send_POST.schema";
import type { Ctx } from "../context";
import { createGroup, editOrDeleteGroupMessage, groupDetail, groupLink, groupMembersAction, joinGroup, joinPreview, listGroups, reactToGroupMessage, sendGroupMessage } from "../groups";
import { runEndpoint } from "../runEndpoint";

export const groupCreate = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: createSchema }, (a, i) => createGroup(ctx, a, i));
export const groupDetailEp = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: detailSchema }, (a, i) => groupDetail(ctx, a, i.groupId));
export const groupJoin = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: joinSchema }, (a, i) => joinGroup(ctx, a, i.code));
export const groupLinkEp = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: linkSchema }, (a, i) => groupLink(ctx, a, i));
export const groupList = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (a) => listGroups(ctx, a));
export const groupMembers = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: membersSchema }, (a, i) => groupMembersAction(ctx, a, i));
export const groupMessage = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: messageSchema }, (a, i) => editOrDeleteGroupMessage(ctx, a, i));
export const groupReact = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: reactSchema }, (a, i) => reactToGroupMessage(ctx, a, i));
export const groupSend = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: sendSchema }, (a, i) => sendGroupMessage(ctx, a, i));

// Public card for a group link: only the group's name and how many people are in it (no sign-in needed).
export async function groupJoinPreview(request: Request, ctx: Ctx): Promise<Response> {
  const reply = (data: unknown, status = 200) => new Response(superjson.stringify(data), { status });
  try {
    const input = previewSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const p = await joinPreview(ctx, input.code);
    return p ? reply(p) : reply({ error: "This group link is no longer valid." }, 404);
  } catch {
    return reply({ error: "This group link isn't valid." }, 400);
  }
}
