import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { signedPrivateUrl } from "../../helpers/tutorAccess";
import { getMyProfile } from "../../helpers/tutorProfile";
import type { OutputType } from "./my_profile_GET.schema";

// The signed-in approved tutor's own editable profile.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const p = await getMyProfile(db, actor.id);
    return { ...p, sampleFileUrl: p.sampleFileKey ? await signedPrivateUrl(p.sampleFileKey) : null } satisfies OutputType;
  });
}