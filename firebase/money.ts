// The money core: every change to a member's balance goes through applyLedger, inside one Firestore transaction.
//
//   ledger/{id}   one row per money movement, never changed afterwards (the history)
//   wallets/{uid} the running totals the app needs to answer "how much can they spend / withdraw" without adding up the history
//
// The wallet totals mirror the old SQL sums exactly (see helpers/getWithdrawableKobo):
//   balanceKobo  = sum of all ledger amounts
//   depositsKobo = sum of 'deposit', 'voucher_redeem', 'transfer_in'            (money that stays locked until spent)
//   spentKobo    = -sum of the "spending" kinds below                           (what unlocks deposited money)
import type { LedgerKind } from "../helpers/schema";
import { computeWithdrawable } from "../helpers/walletRules";
import { C } from "./collections";
import type { Firestore, Tx } from "./firestore";

export const DEPOSIT_KINDS: LedgerKind[] = ["deposit", "voucher_redeem", "transfer_in"];
export const SPENT_KINDS: LedgerKind[] = [
  "classroom_payment", "course_payment", "task_funding", "quiz_entry", "tutor_fee", "refund",
  "transfer_out", "voucher_purchase", "voucher_refund", "voucher_cashout", "pq_subscription",
];

export type WalletDoc = { userId: number; balanceKobo: number; depositsKobo: number; spentKobo: number; updatedAt: Date; voucherRedeemedKobo?: number; voucherCashedKobo?: number };
export type LedgerInput = {
  userId: number;
  kind: LedgerKind;
  amountKobo: number; // positive = money in, negative = money out
  note?: string;
  externalTxId?: string;
  provider?: string;
  // Give a fixed ID to make a movement happen at most once (for example "deposit_KR-ABC123"): a second attempt fails instead of paying twice.
  onceId?: string;
};

export class InsufficientFundsError extends Error {
  constructor() {
    super("Not enough balance");
    this.name = "InsufficientFundsError";
  }
}
export class DuplicateLedgerError extends Error {
  constructor(public onceId: string) {
    super(`Ledger entry ${onceId} already exists`);
    this.name = "DuplicateLedgerError";
  }
}

export const newId = (): string => crypto.randomUUID().replace(/-/g, "");
const emptyWallet = (userId: number): WalletDoc => ({ userId, balanceKobo: 0, depositsKobo: 0, spentKobo: 0, updatedAt: new Date(0) });

// Applies one entry to a wallet's totals (pure, so it can be tested on its own).
export const applyToWallet = (w: WalletDoc, e: Pick<LedgerInput, "kind" | "amountKobo">, now: Date): WalletDoc => ({
  ...w,
  balanceKobo: w.balanceKobo + e.amountKobo,
  depositsKobo: w.depositsKobo + (DEPOSIT_KINDS.includes(e.kind) ? e.amountKobo : 0),
  spentKobo: w.spentKobo - (SPENT_KINDS.includes(e.kind) ? e.amountKobo : 0),
  // gift money a member redeemed, and how much of it they already cashed out (used to limit the next cash-out)
  voucherRedeemedKobo: (w.voucherRedeemedKobo ?? 0) + (e.kind === "voucher_redeem" ? e.amountKobo : 0),
  voucherCashedKobo: (w.voucherCashedKobo ?? 0) - (e.kind === "voucher_cashout" ? e.amountKobo : 0),
  updatedAt: now,
});

export const walletView = (w: WalletDoc) => ({ balanceKobo: w.balanceKobo, ...computeWithdrawable({ balanceKobo: w.balanceKobo, depositsKobo: w.depositsKobo, spentKobo: w.spentKobo }) });

export async function readWallet(read: Pick<Tx, "get">, userId: number): Promise<WalletDoc> {
  const d = await read.get<WalletDoc>(`${C.wallets}/${userId}`);
  return d ? { ...emptyWallet(userId), ...d.data } : emptyWallet(userId);
}

// Reads every wallet involved first, then queues all the writes: the ledger rows and the new wallet totals.
// Call it inside fs.transaction(). Pass `allowNegative` only for entries that are allowed to take a balance below zero
// (none today); otherwise any entry that would leave a wallet below zero throws InsufficientFundsError.
// Returns each wallet as it will be after the transaction commits.
export async function applyLedger(tx: Tx, entries: LedgerInput[], opts: { allowNegative?: boolean } = {}): Promise<Map<number, WalletDoc>> {
  const now = new Date();
  const wallets = new Map<number, WalletDoc>();
  for (const e of entries) if (!wallets.has(e.userId)) wallets.set(e.userId, await readWallet(tx, e.userId));
  // a fixed-ID movement that already happened must not happen again (checked inside the transaction, so no retry loop)
  for (const e of entries) if (e.onceId && (await tx.get(`${C.ledger}/${e.onceId}`))) throw new DuplicateLedgerError(e.onceId);
  for (const e of entries) {
    if (!Number.isInteger(e.amountKobo) || e.amountKobo === 0) throw new Error("A ledger amount must be a whole, non-zero number of kobo");
    wallets.set(e.userId, applyToWallet(wallets.get(e.userId)!, e, now));
  }
  if (!opts.allowNegative) for (const w of wallets.values()) if (w.balanceKobo < 0) throw new InsufficientFundsError();
  for (const e of entries) {
    const id = e.onceId ?? newId();
    tx.write({
      type: "set",
      path: `${C.ledger}/${id}`,
      mustNotExist: !!e.onceId,
      data: { userId: e.userId, kind: e.kind, amountKobo: e.amountKobo, note: e.note ?? null, externalTxId: e.externalTxId ?? null, provider: e.provider ?? null, createdAt: now },
    });
  }
  for (const w of wallets.values()) tx.write({ type: "set", path: `${C.wallets}/${w.userId}`, data: w });
  return wallets;
}

// Convenience for one-off movements outside a bigger transaction.
export async function postLedger(fs: Firestore, entries: LedgerInput[], opts?: { allowNegative?: boolean }) {
  return fs.transaction((tx) => applyLedger(tx, entries, opts));
}

// Checks a wallet against the full ledger history (sums computed by Firestore). Used by the data import and the nightly check.
export async function reconcileWallet(fs: Firestore, userId: number): Promise<{ ok: boolean; wallet: WalletDoc; fromLedger: { balanceKobo: number; depositsKobo: number; spentKobo: number } }> {
  const wallet = await readWallet(fs, userId);
  const sum = async (kinds?: LedgerKind[]) =>
    (await fs.aggregate(C.ledger, { where: [["userId", "==", userId], ...(kinds ? ([["kind", "in", kinds]] as [string, "in", unknown][]) : [])] }, [{ alias: "s", sumField: "amountKobo" }])).s;
  const [balanceKobo, depositsKobo, spent] = await Promise.all([sum(), sum(DEPOSIT_KINDS), sum(SPENT_KINDS)]);
  const fromLedger = { balanceKobo, depositsKobo, spentKobo: -spent };
  return { ok: wallet.balanceKobo === fromLedger.balanceKobo && wallet.depositsKobo === fromLedger.depositsKobo && wallet.spentKobo === fromLedger.spentKobo, wallet, fromLedger };
}
