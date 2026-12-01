import superjson from "superjson";
import { newSignupCheck } from "../../helpers/signupCheck";
import type { OutputType } from "./signup_check_GET.schema";

// Public (nobody is signed in yet). Never cached, so every visitor gets a new question.
export async function handle(_request: Request) {
  return new Response(superjson.stringify(newSignupCheck() satisfies OutputType), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
