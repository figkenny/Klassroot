import { schema as lockSchema } from "../../endpoints/kp/lock_POST.schema";
import type { Ctx } from "../context";
import { kpSummary, lockKp } from "../kp";
import { runEndpoint } from "../runEndpoint";

export const kpSummaryEp = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "member" }, (a) => kpSummary(ctx, a));
export const kpLock = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "member", schema: lockSchema }, (a, i) => lockKp(ctx, a, i));
