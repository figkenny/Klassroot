import superjson from "superjson";
import { ZodError } from "zod";
import { HttpError } from "../../helpers/HttpError";
import { schema as claimSchema } from "../../endpoints/holiday/claim_POST.schema";
import { schema as registerSchema } from "../../endpoints/holiday/register_POST.schema";
import { schema as verifySchema } from "../../endpoints/holiday/verify_POST.schema";
import { schema as addSchema } from "../../endpoints/admin/holiday_add_POST.schema";
import { schema as remindSchema } from "../../endpoints/admin/holiday_remind_POST.schema";
import { schema as saveSchema } from "../../endpoints/admin/holiday_program_save_POST.schema";
import type { Ctx } from "../context";
import { addCashSignup, adminHoliday, claimHoliday, publicPrograms, registerChild, remindParents, saveProgram, verifyHoliday } from "../holiday";
import { runEndpoint } from "../runEndpoint";

const ok = (data: unknown) => new Response(superjson.stringify(data));
const fail = (status: number, message: string) => new Response(superjson.stringify({ error: message }), { status });

// Public (no sign-in): parents browse, sign up and pay without a Klassroot account.
async function open<T>(fn: () => Promise<T>): Promise<Response> {
  try {
    return ok(await fn());
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message);
    if (e instanceof ZodError) return fail(400, e.errors.map((x) => x.message).join(", "));
    console.error(e);
    return fail(500, "Something went wrong");
  }
}

export const programsGet = (_r: Request, ctx: Ctx) => open(() => publicPrograms(ctx));
export const registerPost = (r: Request, ctx: Ctx) => open(async () => registerChild(ctx, registerSchema.parse(superjson.parse(await r.text())), new URL(r.url).origin));
export const verifyPost = (r: Request, ctx: Ctx) => open(async () => verifyHoliday(ctx, verifySchema.parse(superjson.parse(await r.text())).reference));
export const claimPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: claimSchema }, (a, i) => claimHoliday(ctx, a, i.reference));

// Admin only
export const adminGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin" }, () => adminHoliday(ctx));
export const adminSave = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: saveSchema }, (a, i) => saveProgram(ctx, a, i));
export const adminAdd = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: addSchema }, (a, i) => addCashSignup(ctx, a, i));
export const adminRemind = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: remindSchema }, (a, i) => remindParents(ctx, a, i));
