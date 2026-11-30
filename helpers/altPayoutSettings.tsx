import { parseFeeUsdToMicro, type AltMethod } from "./altPayoutRules";
import { getKoboPerUsd, getSetting, setSetting } from "./offerwallSettings";

// Backend only. Admin switches and fees for PayPal / USDT payouts live in app_settings.
const keys = (m: AltMethod) => ({ enabled: `payout_${m}_enabled`, fee: `payout_${m}_fee_usd` });

export async function getAltPayoutSettings() {
  const koboPerUsd = await getKoboPerUsd();
  const read = async (m: AltMethod) => {
    const k = keys(m);
    const [en, fee] = await Promise.all([getSetting(k.enabled), getSetting(k.fee)]);
    return { enabled: en === "1", feeUsd: fee ?? "0", feeUsdMicro: parseFeeUsdToMicro(fee) };
  };
  const [paypal, usdt] = await Promise.all([read("paypal"), read("usdt")]);
  return { koboPerUsd, paypal, usdt };
}

export async function saveAltPayoutSettings(m: AltMethod, enabled: boolean, feeUsd: string) {
  const k = keys(m);
  await setSetting(k.enabled, enabled ? "1" : "0");
  await setSetting(k.fee, feeUsd || "0");
}

export const ALT_LABEL: Record<AltMethod, string> = { paypal: "PayPal", usdt: "USDT" };