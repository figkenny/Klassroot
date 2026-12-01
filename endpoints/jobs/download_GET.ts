import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { signedPrivateUrl } from "../../helpers/tutorAccess";
import { schema, type OutputType } from "./download_GET.schema";

// The poster gets the file only once the job is paid. The worker and admins can always open it.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const j = await db.selectFrom("jobs").select(["posterId", "workerId", "status", "fileKey", "fileName"]).where("id", "=", input.jobId).executeTakeFirst();
    if (!j || !j.fileKey) throw new HttpError(404, "There is no file yet.");
    const ok = actor.role === "admin" || j.workerId === actor.id || (j.posterId === actor.id && j.status === "paid");
    if (!ok) throw new HttpError(403, j.posterId === actor.id ? "Approve and pay for the work to download it." : "You can't open this file.");
    const url = await signedPrivateUrl(j.fileKey, 300);
    if (!url) throw new HttpError(500, "Could not prepare the download. Please try again.");
    return { url, fileName: j.fileName ?? "work" } satisfies OutputType;
  });
}
