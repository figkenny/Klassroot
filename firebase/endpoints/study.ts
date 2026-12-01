import { schema as studyProgressSchema } from "../../endpoints/study/progress_GET.schema";
import { schema as studyQuizStartSchema } from "../../endpoints/study/quiz_start_POST.schema";
import { schema as studyQuizAnswerSchema } from "../../endpoints/study/quiz_answer_POST.schema";
import { schema as studyAttemptsSchema } from "../../endpoints/study/attempts_GET.schema";
import { schema as studyAttemptSchema } from "../../endpoints/study/attempt_GET.schema";
import { schema as studyReviewSchema } from "../../endpoints/study/review_GET.schema";
import { schema as studyReviewAnswerSchema } from "../../endpoints/study/review_answer_POST.schema";
import { answerLessonQuiz, answerReview, courseProgress, dueReviews, learningOverview, lessonAttemptDetail, listLessonAttempts, startLessonQuiz } from "../study";
import type { Ctx } from "../context";
import { runEndpoint } from "../runEndpoint";

export const studyOverview = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (a) => learningOverview(ctx, a));
export const studyProgress = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: studyProgressSchema }, (a, i) => courseProgress(ctx, a, i.courseId));
export const studyQuizStart = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: studyQuizStartSchema }, (a, i) => startLessonQuiz(ctx, a, i));
export const studyQuizAnswer = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: studyQuizAnswerSchema }, (a, i) => answerLessonQuiz(ctx, a, i));
export const studyAttempts = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: studyAttemptsSchema }, (a, i) => listLessonAttempts(ctx, a, i).then((attempts) => ({ attempts })));
export const studyAttempt = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: studyAttemptSchema }, (a, i) => lessonAttemptDetail(ctx, a, i.id));
export const studyReview = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: studyReviewSchema }, (a, i) => dueReviews(ctx, a, i));
export const studyReviewAnswer = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: studyReviewAnswerSchema }, (a, i) => answerReview(ctx, a, i));
