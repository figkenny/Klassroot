import { HttpError } from "../helpers/HttpError";
import type { Ctx } from "./context";
import { isPaystackConfigured, paystack } from "./paystack";

type PaystackBank = { name: string; code: string; active?: boolean; is_deleted?: boolean | null };
let cache: { at: number; banks: { code: string; name: string }[] } | null = null; // kept while this Worker instance is warm
const SIX_HOURS = 6 * 60 * 60 * 1000;

// Nigerian banks from Paystack. Empty when Paystack isn't connected, and the withdrawal form then falls back to typing the details.
export async function listBanks(ctx: Ctx) {
  if (!isPaystackConfigured(ctx)) return { banks: [] };
  if (cache && Date.now() - cache.at < SIX_HOURS) return { banks: cache.banks };
  const all: PaystackBank[] = [];
  for (let page = 1; page <= 5; page++) {
    const res = await paystack<PaystackBank[]>(ctx, `/bank?country=nigeria&perPage=100&page=${page}`);
    all.push(...res.data);
    if (res.data.length < 100) break;
  }
  const seen = new Set<string>();
  const banks = all
    .filter((b) => b.active !== false && !b.is_deleted && b.code && b.name)
    .filter((b) => (seen.has(b.code) ? false : (seen.add(b.code), true)))
    .map((b) => ({ code: b.code, name: b.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  cache = { at: Date.now(), banks };
  return { banks };
}

export async function resolveAccount(ctx: Ctx, input: { bankCode: string; accountNumber: string }) {
  try {
    const res = await paystack<{ account_name: string }>(ctx, `/bank/resolve?account_number=${encodeURIComponent(input.accountNumber)}&bank_code=${encodeURIComponent(input.bankCode)}`);
    return { accountName: res.data.account_name };
  } catch (e) {
    if (e instanceof HttpError && e.status === 503) throw e;
    throw new HttpError(400, "We couldn't verify that account. Check the bank and account number.");
  }
}
