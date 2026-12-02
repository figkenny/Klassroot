import { schema as decideSchema } from "../../endpoints/admin/tutor_decide_POST.schema";
import { schema as feeSchema } from "../../endpoints/admin/tutor_fee_POST.schema";
import { schema as grantSchema } from "../../endpoints/admin/tutor_grant_POST.schema";
import { schema as recruitsSchema } from "../../endpoints/admin/tutor_recruits_GET.schema";
import { adminTutors, decideTutor, grantTutor, setTutorFee, tutorRecruits } from "../adminTutors";
import { schema as remindSchema } from "../../endpoints/admin/tutor_remind_POST.schema";
import type { Ctx } from "../context";
import { reminderOverview, sendReminder } from "../tutorReminders";
import { runEndpoint } from "../runEndpoint";

export const tutorsGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin" }, () => adminTutors(ctx));
export const tutorDecidePost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: decideSchema }, (a, i) => decideTutor(ctx, a, i));
export const tutorFeePost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: feeSchema }, (a, i) => setTutorFee(ctx, a, i));
export const tutorGrantPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: grantSchema }, (a, i) => grantTutor(ctx, a, i));
export const tutorRecruitsGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: recruitsSchema }, (_a, i) => tutorRecruits(ctx, i.filter));
export const tutorRemindersGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin" }, () => reminderOverview(ctx));
export const tutorRemindPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: remindSchema }, (a, i) => sendReminder(ctx, a, i));
