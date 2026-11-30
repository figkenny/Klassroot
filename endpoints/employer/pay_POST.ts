import { nanoid } from "nanoid";
import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { isPaystackConfigured, paystack } from "../../helpers/paystack";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./pay_POST.schema";

// Starts an online deposit with Paystack. The amount is only used to create a pending deposit; the balance is
// credited later, after Paystack confirms the payment server-to-server.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (!isPaystackConfigured()) {
      throw new HttpError(503, "Online payments are not switched on yet. Please try again later.");
    }
    const reference = `KR-${nanoid(12).toUpperCase().replace(/[^A-Z0-9]/g, "X")}`;
    const origin = request.headers.get("origin") ?? new URL(request.url).origin;

    await db
      .insertInto("deposits")
      .values({ userId: actor.id, amountKobo: input.amountKobo, reference, provider: "paystack" })
      .execute();

    try {
      const res = await paystack<{ authorization_url: string; reference: string }>("/transaction/initialize", {
        method: "POST",
        body: {
          email: actor.email,
          amount: input.amountKobo, // Paystack takes the amount in kobo
          currency: "NGN",
          reference,
          callback_url: `${origin}/payment/return`,
          metadata: { app: "Klassroot", memberId: actor.id, purpose: "Add funds to balance" },
        },
      });
      if (!res.data?.authorization_url) throw new HttpError(502, "Could not start the payment. Please try again.");
      return { link: res.data.authorization_url, reference } satisfies OutputType;
    } catch (e) {
      // nothing was charged: remove the unused pending deposit
      await db.deleteFrom("deposits").where("reference", "=", reference).where("status", "=", "pending").execute();
      throw e;
    }
  });
}
