import { HttpError } from "./HttpError";

// Backend only. Talks to Paystack with the secret key stored as the PAYSTACK_SECRET_KEY environment variable
// (never in the browser, never in code).
const BASE = "https://api.paystack.co";

// read through a cast so the code compiles whether or not the key has been connected yet
export const getPaystackSecret = (): string | undefined =>
  (process.env as Record<string, string | undefined>).PAYSTACK_SECRET_KEY || undefined;

export const isPaystackConfigured = () => !!getPaystackSecret();

type PaystackResponse<T> = { status: boolean; message?: string; data: T };

export async function paystack<T>(
  path: string,
  opts: { method?: "GET" | "POST"; body?: unknown } = {}
): Promise<PaystackResponse<T>> {
  const secret = getPaystackSecret();
  if (!secret) {
    throw new HttpError(503, "Online payments are not switched on yet. Please try again later.");
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: opts.method ?? "GET",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch (e) {
    console.error("paystack network error", e);
    throw new HttpError(502, "The payment service is unavailable. Please try again.");
  }
  const json = (await res.json().catch(() => null)) as PaystackResponse<T> | null;
  if (!json) throw new HttpError(502, "The payment service is unavailable. Please try again.");
  if (!res.ok || json.status !== true) {
    console.error("paystack error", res.status, json.message);
    throw new HttpError(res.status === 404 ? 404 : 502, json.message || "The payment service could not complete this request.");
  }
  return json;
}

// What /transaction/verify returns that we rely on (amount is in kobo)
export type PaystackTransaction = {
  id: number;
  reference: string;
  status: string; // "success" | "failed" | "abandoned" | ...
  amount: number;
  currency: string;
};