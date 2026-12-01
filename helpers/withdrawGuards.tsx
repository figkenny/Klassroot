import { sql } from "kysely";
import { db } from "./db";
import { formatNaira } from "./formatNaira";
import { HttpError } from "./HttpError";
import { isPaymentDay, PAYMENT_DAY_CLOSED_MESSAGE } from "./paymentDay";
import { getRiskLevel } from "./offerwallFraud";
import { getWithdrawLimits } from "./offerwallSettings";

// Backend only. Rules every withdrawal (bank, PayPal, USDT) must pass before money is set aside.
export async function assertWithdrawAllowed(userId: number, amountKobo: number): Promise<void> {
  // Friday is payment day: requests are open every other day
  if (isPaymentDay()) throw new HttpError(400, PAYMENT_DAY_CLOSED_MESSAGE);
  const risk = await getRiskLevel(userId);
  if (risk.level === "HIGH" || risk.level === "BLOCKED") {
    throw new HttpError(403, "Your withdrawal needs a quick review by our team. Please contact support.");
  }
  const limits = await getWithdrawLimits();
  if (limits.minKobo > 0 && amountKobo < limits.minKobo) {
    throw new HttpError(400, `Minimum withdrawal is ${formatNaira(limits.minKobo)}`);
  }
  if (limits.maxKobo > 0 && amountKobo > limits.maxKobo) {
    throw new HttpError(400, `Maximum withdrawal is ${formatNaira(limits.maxKobo)} per request`);
  }
  const windowSum = async (ms: number) =>
    (
      await db
        .selectFrom("withdrawals")
        .select(sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("n"))
        .where("userId", "=", userId)
        .where("status", "in", ["pending", "paid"])
        .where("createdAt", ">", new Date(Date.now() - ms))
        .executeTakeFirstOrThrow()
    ).n;
  if (limits.dailyKobo > 0 && (await windowSum(24 * 3600 * 1000)) + amountKobo > limits.dailyKobo) {
    throw new HttpError(400, `Daily withdrawal limit is ${formatNaira(limits.dailyKobo)}. Please try again tomorrow.`);
  }
  if (limits.weeklyKobo > 0 && (await windowSum(7 * 24 * 3600 * 1000)) + amountKobo > limits.weeklyKobo) {
    throw new HttpError(400, `Weekly withdrawal limit is ${formatNaira(limits.weeklyKobo)}.`);
  }
}