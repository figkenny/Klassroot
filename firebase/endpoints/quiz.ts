import { schema as joinSchema } from "../../endpoints/quiz/join_POST.schema";
import { schema as matchPlaySchema } from "../../endpoints/quiz/match_play_POST.schema";
import { schema as myBracketSchema } from "../../endpoints/quiz/my_bracket_GET.schema";
import { schema as playSchema } from "../../endpoints/quiz/play_POST.schema";
import { schema as standingsSchema } from "../../endpoints/quiz/standings_GET.schema";
import type { Ctx } from "../context";
import { joinCompetition, listCompetitions, myBracket, playMatch, playRound, standings } from "../quiz";
import { runEndpoint } from "../runEndpoint";

export const quizJoin = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: joinSchema }, (actor, input) => joinCompetition(ctx, actor, input.competitionId));
export const quizList = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (actor) => listCompetitions(ctx, actor));
export const quizPlay = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: playSchema }, (actor, input) => playRound(ctx, actor, input));
export const quizMatchPlay = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: matchPlaySchema }, (actor, input) => playMatch(ctx, actor, input));
export const quizStandings = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: standingsSchema }, (actor, input) => standings(ctx, actor, input.competitionId));
export const quizMyBracket = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: myBracketSchema }, (actor, input) => myBracket(ctx, actor, input.competitionId));
