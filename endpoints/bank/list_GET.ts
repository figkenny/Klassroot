import { isPaystackConfigured, paystack } from "../../helpers/paystack";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { BankOption, OutputType } from "./list_GET.schema";

let cache: { at: number; banks: BankOption[] } | null = null;
const SIX_HOURS = 6 * 60 * 60 * 1000;

type PaystackBank = { name: string; code: string; active?: boolean; is_deleted?: boolean | null; country?: string };

// Nigerian banks from Paystack (cached for 6 hours). Empty list when Paystack isn't connected, and the withdrawal
// form then falls back to typing the bank details by hand.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async () => {
    if (!isPaystackConfigured()) return { banks: [] } satisfies OutputType;
    if (cache && Date.now() - cache.at < SIX_HOURS) return { banks: cache.banks } satisfies OutputType;

    const all: PaystackBank[] = [];
    for (let page = 1; page <= 5; page++) {
      const res = await paystack<PaystackBank[]>(`/bank?country=nigeria&perPage=100&page=${page}`);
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
    return { banks } satisfies OutputType;
  });
}
