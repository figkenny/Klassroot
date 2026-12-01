import superjson from "superjson";
import { confirmPaystackDeposit } from "../../helpers/confirmPaystackDeposit";
import { getPaystackSecret } from "../../helpers/paystack";
import { verifyPaystackSignature } from "../../helpers/paystackSignature";

// Paystack calls this when a payment finishes. We only accept requests signed with our secret key
// (HMAC-SHA512 of the raw body), and even then we never trust the body: the deposit is re-verified with Paystack.
const json = (data: unknown, status = 200) =>
  new Response(superjson.stringify(data), { status, headers: { "Content-Type": "application/json" } });

export async function handle(request: Request) {
  const secret = getPaystackSecret();
  if (!secret) return json({ error: "Not configured" }, 503);

  const raw = await request.text();
  if (!verifyPaystackSignature(raw, request.headers.get("x-paystack-signature"), secret)) {
    return json({ error: "Invalid signature" }, 401);
  }

  try {
    const body = JSON.parse(raw) as { event?: string; data?: { reference?: string } };
    const reference = body?.data?.reference;
    if (body?.event === "charge.success" && typeof reference === "string" && reference.length <= 64) {
      await confirmPaystackDeposit(reference);
    }
  } catch (e) {
    console.error("webhook processing error", e);
  }
  return json({ ok: true });
}