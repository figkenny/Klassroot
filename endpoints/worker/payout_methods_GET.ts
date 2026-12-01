import { ALT_LABEL, getAltPayoutSettings } from "../../helpers/altPayoutSettings";
import { USDT_NETWORKS } from "../../helpers/altPayoutRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType, PayoutMethod } from "./payout_methods_GET.schema";

// Only methods the admin has switched on, and only when the USD rate is set (we can't convert without it).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member" }, async () => {
    const s = await getAltPayoutSettings();
    const methods: PayoutMethod[] = [];
    if (s.koboPerUsd > 0) {
      if (s.paypal.enabled) {
        methods.push({ method: "paypal", label: ALT_LABEL.paypal, feeUsd: s.paypal.feeUsdMicro / 1_000_000, networks: [] });
      }
      if (s.usdt.enabled) {
        methods.push({ method: "usdt", label: ALT_LABEL.usdt, feeUsd: s.usdt.feeUsdMicro / 1_000_000, networks: USDT_NETWORKS });
      }
    }
    return { methods, nairaPerUsd: s.koboPerUsd > 0 ? s.koboPerUsd / 100 : null } satisfies OutputType;
  });
}