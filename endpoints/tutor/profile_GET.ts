import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { getPublicProfile } from "../../helpers/tutorProfile";
import { schema, type OutputType } from "./profile_GET.schema";

// What anyone signed in can see about an approved tutor. The CV is never shown.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (_actor, input) => (await getPublicProfile(db, input.id)) satisfies OutputType);
}