import { db } from "../../helpers/db";
import { getClassAccess } from "../../helpers/classroomAccess";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { signedPrivateUrl } from "../../helpers/tutorAccess";
import { schema, type OutputType } from "./attachment_access_GET.schema";

// Only the tutor, admins and students who paid to join the class can open a file, and only through a short-lived view.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const f = await db
      .selectFrom("classroomAttachments")
      .innerJoin("classroomPosts", "classroomPosts.id", "classroomAttachments.postId")
      .select(["classroomAttachments.kind", "classroomAttachments.fileName", "classroomAttachments.storageKey", "classroomPosts.classroomId"])
      .where("classroomAttachments.id", "=", input.attachmentId)
      .executeTakeFirst();
    if (!f) throw new HttpError(404, "File not found");
    const a = await getClassAccess(f.classroomId, actor.id, actor.role);
    if (!a.canView) throw new HttpError(403, "Join this class to open its files.");

    const watermark = `${actor.displayName} · ${actor.email}`.slice(0, 80);
    const canDownload = a.isTutor || a.isAdmin;
    const url = await signedPrivateUrl(f.storageKey, 600);
    if (!url) throw new HttpError(500, "Could not open this file. Please try again.");

    if (f.kind === "pdf") {
      const res = await fetch(url);
      if (!res.ok) throw new HttpError(500, "Could not open this file. Please try again.");
      const pdfBase64 = Buffer.from(await res.arrayBuffer()).toString("base64");
      return { kind: "pdf", fileName: f.fileName, pdfBase64, watermark, canDownload } satisfies OutputType;
    }
    return { kind: "video", fileName: f.fileName, url, watermark, canDownload } satisfies OutputType;
  });
}
