import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./submit_POST.schema";

// Submitting task proof is no longer offered on Klassroot.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "worker", schema }, async (): Promise<OutputType> => {
    throw new HttpError(410, "Tasks are no longer offered on Klassroot.");
  });
}
