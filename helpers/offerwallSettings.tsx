import { db } from "./db";
import { rateToKoboPerUsd } from "./offerwallMath";

// Backend only. Admin-controlled numbers live in app_settings.
export const SETTING_USD_NGN_RATE = "usd_ngn_rate";
export const SETTING_PUBLIC_BASE_URL = "public_base_url";
export const SETTING_REFERRAL_OFFER_PERCENT = "referral_offer_percent";
export const SETTING_WITHDRAW_MIN = "withdraw_min_kobo";
export const SETTING_WITHDRAW_MAX = "withdraw_max_kobo";
export const SETTING_WITHDRAW_DAILY = "withdraw_daily_kobo";
export const SETTING_WITHDRAW_WEEKLY = "withdraw_weekly_kobo";

// 0 or missing = no extra limit
export async function getWithdrawLimits() {
  const num = async (k: string) => Math.max(0, parseInt((await getSetting(k)) ?? "0", 10) || 0);
  const [minKobo, maxKobo, dailyKobo, weeklyKobo] = await Promise.all([
    num(SETTING_WITHDRAW_MIN),
    num(SETTING_WITHDRAW_MAX),
    num(SETTING_WITHDRAW_DAILY),
    num(SETTING_WITHDRAW_WEEKLY),
  ]);
  return { minKobo, maxKobo, dailyKobo, weeklyKobo };
}

export async function getSetting(key: string): Promise<string | null> {
  const row = await db.selectFrom("appSettings").select("value").where("key", "=", key).executeTakeFirst();
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db
    .insertInto("appSettings")
    .values({ key, value })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value }))
    .execute();
}

export async function getKoboPerUsd(): Promise<number> {
  return rateToKoboPerUsd(await getSetting(SETTING_USD_NGN_RATE));
}

export async function getPublicBaseUrl(fallbackHost?: string | null): Promise<string> {
  const configured = await getSetting(SETTING_PUBLIC_BASE_URL);
  if (configured && /^https:\/\/[^/\s]+$/.test(configured)) return configured;
  return `https://${fallbackHost || "www.klassroot.com"}`;
}