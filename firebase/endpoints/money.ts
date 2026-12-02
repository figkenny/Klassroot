import { confirmHolidayPayment } from "../holiday";
import superjson from "superjson";
import { HttpError } from "../../helpers/HttpError";
import { schema as paySchema } from "../../endpoints/employer/pay_POST.schema";
import { schema as verifySchema } from "../../endpoints/employer/pay_verify_POST.schema";
import { schema as withdrawSchema } from "../../endpoints/worker/withdraw_POST.schema";
import { schema as sendSchema } from "../../endpoints/transfer/send_POST.schema";
import { C } from "../collections";
import type { Ctx } from "../context";
import { confirmDeposit, startDeposit, type DepositDoc } from "../deposits";
import { isPaystackConfigured, verifyPaystackSignature } from "../paystack";
import { runEndpoint } from "../runEndpoint";
import { sendTransfer } from "../transfers";
import { requestWithdrawal } from "../withdrawals";

const json = (data: unknown, status = 200) => new Response(superjson.stringify(data), { status, headers: { "Content-Type": "application/json" } });

// POST /_api/employer/pay  (start an online deposit)
export const pay = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any", schema: paySchema }, async (actor, input) => {
    if (!isPaystackConfigured(ctx)) throw new HttpError(503, "Online payments are not switched on yet. Please try again later.");
    const origin = request.headers.get("origin") ?? new URL(request.url).origin;
    return startDeposit(ctx, actor, input.amountKobo, origin);
  });

// POST /_api/employer/pay_verify  (the return page asks "did my payment go through?")
export const payVerify = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any", schema: verifySchema }, async (actor, input) => {
    const dep = await ctx.fs.get<DepositDoc>(`${C.deposits}/${input.reference}`);
    if (!dep || dep.data.userId !== actor.id) return { status: "unknown" as const }; // never reveal other people's deposits
    const why: string[] = [];
    try {
      const status = await confirmDeposit(ctx, input.reference, why);
      return why.length ? { status, detail: why.join("; ").slice(0, 300) } : { status };
    } catch (e) {
      console.error("deposit confirm failed", e);
      return { status: "pending" as const, detail: `Saving the deposit failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) };
    }
  });

// POST /_api/paystack/webhook  (only requests signed with our secret key are accepted; the payment is then re-checked with Paystack)
export async function paystackWebhook(request: Request, ctx: Ctx): Promise<Response> {
  const secret = ctx.env.PAYSTACK_SECRET_KEY;
  if (!secret) return json({ error: "Not configured" }, 503);
  const raw = await request.text();
  if (!(await verifyPaystackSignature(raw, request.headers.get("x-paystack-signature"), secret))) return json({ error: "Invalid signature" }, 401);
  try {
    const body = JSON.parse(raw) as { event?: string; data?: { reference?: string } };
    const reference = body?.data?.reference;
    if (body?.event === "charge.success" && typeof reference === "string" && reference.length <= 64) {
      if (reference.startsWith("HOL-")) await confirmHolidayPayment(ctx, reference);
      else await confirmDeposit(ctx, reference);
    }
  } catch (e) {
    console.error("webhook processing error", e);
    return json({ error: "Try again" }, 500); // lets Paystack send it again
  }
  return json({ ok: true });
}

// POST /_api/worker/withdraw
export const withdraw = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "member", schema: withdrawSchema }, async (actor, input) => {
    await requestWithdrawal(ctx, actor, input);
    return { ok: true as const };
  });

// POST /_api/transfer/send
export const transferSend = (request: Request, ctx: Ctx) =>
  runEndpoint(request, ctx, { rule: "any", schema: sendSchema }, (actor, input) => sendTransfer(ctx, actor, input));
