import { schema as classQuestionsSchema } from "../../endpoints/ai/class_questions_POST.schema";
import { schema as classworkSchema } from "../../endpoints/ai/classwork_POST.schema";
import { schema as lessonSchema } from "../../endpoints/ai/lesson_POST.schema";
import { schema as questionsSchema } from "../../endpoints/ai/questions_POST.schema";
import { schema as researchSchema } from "../../endpoints/ai/research_POST.schema";
import { schema as teachSchema } from "../../endpoints/ai/teach_POST.schema";
import type { Ctx } from "../context";
import { runEndpoint } from "../runEndpoint";
import { classQuestions, classwork, examQuestions, lessonDraft, research, teach } from "../tutorAssistant";

export const classQuestionsPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: classQuestionsSchema }, (a, i) => classQuestions(ctx, a, i));
export const classworkPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: classworkSchema }, (a, i) => classwork(ctx, a, i));
export const lessonPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: lessonSchema }, (a, i) => lessonDraft(ctx, a, i));
export const questionsPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: questionsSchema }, (a, i) => examQuestions(ctx, a, i));
export const researchPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: researchSchema }, (a, i) => research(ctx, a, i.query));
export const teachPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: teachSchema }, (a, i) => teach(ctx, a, i));
