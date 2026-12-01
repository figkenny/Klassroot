import { schema as bracketGetSchema } from "../../endpoints/admin/quiz_bracket_GET.schema";
import { schema as bracketPostSchema } from "../../endpoints/admin/quiz_bracket_POST.schema";
import { schema as quizSchema } from "../../endpoints/admin/quiz_POST.schema";
import { bracketAction, bracketView, quizAction } from "../adminQuizRun";
import type { Ctx } from "../context";
import { runEndpoint } from "../runEndpoint";

export const quizPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: quizSchema }, (a, i) => quizAction(ctx, a, i));
export const bracketGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: bracketGetSchema }, (_a, i) => bracketView(ctx, i));
export const bracketPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: bracketPostSchema }, (a, i) => bracketAction(ctx, a, i));
