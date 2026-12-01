// Classes and courses: the paid parts (enrollment, exam fee, certificate fee).
import { schema as classEnrollSchema } from "../../endpoints/class/enroll_POST.schema";
import { schema as courseEnrollSchema } from "../../endpoints/course/enroll_POST.schema";
import { schema as examPaySchema } from "../../endpoints/course/exam_pay_POST.schema";
import { schema as certPaySchema } from "../../endpoints/course/certificate_pay_POST.schema";
import type { Ctx } from "../context";
import { enrollInClass, enrollInCourse, payCertificateFee, payExamFee } from "../enrollment";
import { runEndpoint } from "../runEndpoint";

export const classEnroll = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any", schema: classEnrollSchema }, async (actor, input) => {
    await enrollInClass(ctx, actor, input);
    return { ok: true as const };
  });
export const courseEnroll = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any", schema: courseEnrollSchema }, async (actor, input) => {
    await enrollInCourse(ctx, actor, input);
    return { ok: true as const };
  });
export const examPay = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any", schema: examPaySchema }, async (actor, input) => {
    await payExamFee(ctx, actor, input.courseId);
    return { ok: true as const };
  });
export const certificatePay = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any", schema: certPaySchema }, (actor, input) => payCertificateFee(ctx, actor, input.courseId));
