// Talks to Paystack from the Worker. The secret key comes from Cloudflare (PAYSTACK_SECRET_KEY), never from the code.
import { HttpError } from "../helpers/HttpError";
import type { Ctx } from "./context";

const BASE = "https://api.paystack.co";
export const isPaystackConfigured = (ctx: Ctx) => !!ctx.env.PAYSTACK_SECRET_KEY;

type PaystackResponse<T> = { status: boolean; message?: string; data: T };
export type PaystackTransaction = { id: number; reference: string; status: string; amount: number; currency: string };

export async function paystack<T>(ctx: Ctx, path: string, opts: { method?: "GET" | "POST"; body?: unknown } = {}): Promise<PaystackResponse<T>> {
  const secret = ctx.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new HttpError(503, "Online payments are not switched on yet. Please try again later.");
  let res: Response;
  try {
    res = await ctx.fetch(`${BASE}${path}`, {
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

// Paystack signs every webhook with HMAC-SHA512 of the RAW body, keyed with the secret key, as a hex digest in "x-paystack-signature".
export const paystackSignature = async (rawBody: string, secret: string): Promise<string> => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
};

export const verifyPaystackSignature = async (rawBody: string, header: string | null | undefined, secret: string): Promise<boolean> => {
  if (!header || !secret) return false;
  const expected = await paystackSignature(rawBody, secret);
  const given = header.trim().toLowerCase();
  if (expected.length !== given.length) return false;
  let diff = 0; // compare every character so the time taken doesn't reveal how much matched
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
};
