import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { saveMyProfile } from "../../helpers/tutorProfile";
import { schema, type OutputType } from "./profile_POST.schema";

// A tutor can only ever save THEIR OWN profile (the id comes from the sign-in, never from the request).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await saveMyProfile(db, actor.id, input);
    return { ok: true } satisfies OutputType;
  });
}