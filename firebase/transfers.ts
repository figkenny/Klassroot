import { accountState } from "../helpers/accountStatus";
import { HttpError } from "../helpers/HttpError";
import { formatNaira } from "../helpers/formatNaira";
import { MAX_TRANSFERS_PER_DAY, MAX_TRANSFER_KOBO, MAX_TRANSFER_TOTAL_PER_DAY_KOBO, MIN_TRANSFER_KOBO, cleanEmail, maskedName, validTransferAmount } from "../helpers/transferRules";
import { C } from "./collections";
import type { Ctx } from "./context";
import type { UserDoc } from "./auth";
import { nextNumericId } from "./counters";
import { InsufficientFundsError, applyLedger } from "./money";
import { notificationWrite } from "./notify";

// Sending money to another member. Both wallets change in ONE transaction: either both move or neither does.
export async function sendTransfer(ctx: Ctx, actor: { id: number; displayName: string; role: string }, input: { email: string; amountKobo: number; note: string }) {
  if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't send money to members.");
  if (!validTransferAmount(input.amountKobo)) throw new HttpError(400, `You can send between ${formatNaira(MIN_TRANSFER_KOBO)} and ${formatNaira(MAX_TRANSFER_KOBO)} at a time.`);

  const found = await ctx.fs.query<UserDoc>(C.users, { where: [["emailLower", "==", cleanEmail(input.email)]], limit: 1 });
  const to = found[0]?.data;
  if (!to || to.role === "admin" || accountState({ suspendedUntil: to.suspendedUntil, removedAt: to.removedAt }) !== "active") throw new HttpError(404, "We couldn't find an active member with that email.");
  if (to.id === actor.id) throw new HttpError(400, "You can't send money to yourself.");

  // daily limits (computed by Firestore from the last 24 hours of this person's transfers)
  const day = await ctx.fs.aggregate(C.walletTransfers, { where: [["senderId", "==", actor.id], ["createdAt", ">", new Date(Date.now() - 24 * 3600_000)]] }, [{ alias: "n", count: true }, { alias: "total", sumField: "amountKobo" }]);
  if (day.n >= MAX_TRANSFERS_PER_DAY) throw new HttpError(429, `You can make ${MAX_TRANSFERS_PER_DAY} transfers in 24 hours. Try again later.`);
  if (day.total + input.amountKobo > MAX_TRANSFER_TOTAL_PER_DAY_KOBO) throw new HttpError(429, `You can send up to ${formatNaira(MAX_TRANSFER_TOTAL_PER_DAY_KOBO)} in 24 hours. Try again later.`);

  let balanceKobo = 0;
  try {
    await ctx.fs.transaction(async (tx) => {
      const id = await nextNumericId(tx, "walletTransfers");
      const wallets = await applyLedger(tx, [
        { userId: actor.id, kind: "transfer_out", amountKobo: -input.amountKobo, note: `Sent to ${maskedName(to.displayName)}`.slice(0, 120) },
        { userId: to.id, kind: "transfer_in", amountKobo: input.amountKobo, note: `From ${maskedName(actor.displayName)}`.slice(0, 120) },
      ]);
      balanceKobo = wallets.get(actor.id)!.balanceKobo;
      tx.write({ type: "set", path: `${C.walletTransfers}/${id}`, mustNotExist: true, data: { id, senderId: actor.id, recipientId: to.id, amountKobo: input.amountKobo, note: input.note, createdAt: new Date() } });
      tx.write(notificationWrite(to.id, {
        type: "transfer",
        title: `${formatNaira(input.amountKobo)} received`,
        body: `${actor.displayName} sent you money${input.note ? `: "${input.note}"` : ""}. You can spend it on classes, courses and the Quiz Arena.`,
        link: "/dashboard?tab=wallet",
      }));
    });
  } catch (e) {
    if (e instanceof InsufficientFundsError) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
    throw e;
  }
  return { balanceKobo, toName: maskedName(to.displayName) };
}
