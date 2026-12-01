import { HttpError } from "../../helpers/HttpError";
import { paystack } from "../../helpers/paystack";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./resolve_POST.schema";

// Asks the bank (through Paystack) who owns an account number.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member", schema }, async (_actor, input) => {
    try {
      const res = await paystack<{ account_name: string }>(
        `/bank/resolve?account_number=${encodeURIComponent(input.accountNumber)}&bank_code=${encodeURIComponent(input.bankCode)}`
      );
      return { accountName: res.data.account_name } satisfies OutputType;
    } catch (e) {
      if (e instanceof HttpError && e.status === 503) throw e;
      throw new HttpError(400, "We couldn't verify that account. Check the bank and account number.");
    }
  });
}
