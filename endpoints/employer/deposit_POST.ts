import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./deposit_POST.schema";

// Manual bank-transfer deposits are switched off: employers add funds with online payment only
// (see employer/pay). Kept as an endpoint so any old screen gets a clear message, not a crash.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "employer", schema }, async (): Promise<OutputType> => {
    throw new HttpError(410, "Manual bank transfers are no longer available. Please add funds with online payment.");
  });
}
