import { createHmac, timingSafeEqual } from "crypto";

// Paystack signs every webhook with HMAC-SHA512 of the RAW request body, keyed with the secret key,
// and sends the hex digest in the "x-paystack-signature" header.
export const paystackSignature = (rawBody: string, secret: string): string =>
  createHmac("sha512", secret).update(rawBody).digest("hex");

export const verifyPaystackSignature = (rawBody: string, header: string | null | undefined, secret: string): boolean => {
  if (!header || !secret) return false;
  const expected = Buffer.from(paystackSignature(rawBody, secret));
  const given = Buffer.from(header.trim().toLowerCase());
  return expected.length === given.length && timingSafeEqual(expected, given);
};