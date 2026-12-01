// Worker and employer screens. Tasks (micro-jobs) are no longer offered, exactly as in the old code: those endpoints answer 410
// or show an empty list. Only real money screens (history, dashboard, PayPal/USDT payouts) do work.
import { HttpError } from "../../helpers/HttpError";
import { schema as withdrawAltSchema } from "../../endpoints/worker/withdraw_alt_POST.schema";
import { requestAltWithdrawal, payoutMethods } from "../altPayout";
import { C } from "../collections";
import type { Ctx } from "../context";
import { readWallet } from "../money";
import { runEndpoint } from "../runEndpoint";

export const workerWithdrawAlt = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "member", schema: withdrawAltSchema }, (actor, input) => requestAltWithdrawal(ctx, actor, input));
export const workerPayoutMethods = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "member" }, () => payoutMethods(ctx));
export const workerHistory = (r: Request, ctx: Ctx) =>
  runEndpoint(r, ctx, { rule: "member" }, async (actor) => {
    const wds = await ctx.fs.query<{ id: number; amountKobo: number; feeKobo: number; bankName: string; accountNumber: string; status: string; createdAt: Date }>(C.withdrawals, { where: [["userId", "==", actor.id]], orderBy: [["createdAt", "desc"]], limit: 50 });
    return { submissions: [] as never[], withdrawals: wds.map((d) => ({ id: d.data.id, amountKobo: d.data.amountKobo, feeKobo: d.data.feeKobo, bankName: d.data.bankName, accountNumber: d.data.accountNumber, status: d.data.status, createdAt: d.data.createdAt })) };
  });
export const workerTasks = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "worker" }, async () => [] as never[]);
export const workerProofUpload = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "worker" }, async () => { throw new HttpError(410, "Tasks are no longer offered on Klassroot."); });
export const workerSubmit = workerProofUpload;
export const employerTasks = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "employer" }, async () => { throw new HttpError(410, "Tasks are no longer offered on Klassroot."); });
export const employerDeposit = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "employer" }, async () => { throw new HttpError(410, "Manual bank transfers are no longer available. Please add funds with online payment."); });
export const employerTaskStatus = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "employer" }, async () => { throw new HttpError(404, "Task not found"); });
export const employerDashboard = (r: Request, ctx: Ctx) =>
  runEndpoint(r, ctx, { rule: "employer" }, async (actor) => {
    const [wallet, setting, deposits] = await Promise.all([
      readWallet(ctx.fs, actor.id),
      ctx.fs.get<{ value: string }>(`${C.appSettings}/payment_instructions`),
      ctx.fs.query<{ id: number; amountKobo: number; reference: string; status: string; createdAt: Date }>(C.deposits, { where: [["userId", "==", actor.id]], orderBy: [["createdAt", "desc"]], limit: 20 }),
    ]);
    return { balanceKobo: wallet.balanceKobo, paymentInstructions: setting?.data.value ?? "", tasks: [] as never[], deposits: deposits.map((d) => ({ id: d.data.id, amountKobo: d.data.amountKobo, reference: d.data.reference, status: d.data.status, createdAt: d.data.createdAt })) };
  });
