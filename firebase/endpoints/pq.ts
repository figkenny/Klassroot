import { schema as attemptSchema } from "../../endpoints/pq/attempt_GET.schema";
import { schema as saveSchema } from "../../endpoints/pq/save_POST.schema";
import { schema as startSchema } from "../../endpoints/pq/start_POST.schema";
import { schema as submitSchema } from "../../endpoints/pq/submit_POST.schema";
import { schema as subscribeSchema } from "../../endpoints/pq/subscribe_POST.schema";
import type { Ctx } from "../context";
import { getAttempt, overview, saveAnswers, startAttempt, submitAttempt, subscribe } from "../pq";
import { runEndpoint } from "../runEndpoint";

export const pqAttempt = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: attemptSchema }, (actor, i) => getAttempt(ctx, actor, i.id));
export const pqOverview = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (actor) => overview(ctx, actor));
export const pqSave = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: saveSchema }, (actor, i) => saveAnswers(ctx, actor, i.id, i.answers));
export const pqStart = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: startSchema }, (actor, i) => startAttempt(ctx, actor, i));
export const pqSubmit = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: submitSchema }, (actor, i) => submitAttempt(ctx, actor, i.id, i.answers));
export const pqSubscribe = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: subscribeSchema }, (actor, i) => subscribe(ctx, actor, i.months));
