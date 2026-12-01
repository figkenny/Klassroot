import { schema as userSchema } from "../../endpoints/admin/user_GET.schema";
import { schema as usersSchema } from "../../endpoints/admin/users_GET.schema";
import { schema as statusSchema } from "../../endpoints/admin/user_status_POST.schema";
import { schema as resetSchema } from "../../endpoints/admin/user_reset_link_POST.schema";
import { schema as moneyUserSchema } from "../../endpoints/admin/money_user_GET.schema";
import { schema as moneyUsersSchema } from "../../endpoints/admin/money_users_GET.schema";
import { makeResetLink, memberDetail, memberList, moneyUser, moneyUsers, setMemberStatus } from "../adminMembers";
import type { Ctx } from "../context";
import { runEndpoint } from "../runEndpoint";

export const userGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: userSchema }, (_a, i) => memberDetail(ctx, i.id));
export const usersGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: usersSchema }, (_a, i) => memberList(ctx, i));
export const userStatusPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: statusSchema }, (a, i) => setMemberStatus(ctx, a, i));
export const userResetLinkPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: resetSchema }, (a, i) => makeResetLink(ctx, a, i.userId, r));
export const moneyUserGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: moneyUserSchema }, (_a, i) => moneyUser(ctx, i.userId));
export const moneyUsersGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: moneyUsersSchema }, (_a, i) => moneyUsers(ctx, i));
