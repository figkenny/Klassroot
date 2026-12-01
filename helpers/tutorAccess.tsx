import { getInfo, getUrl } from "@floot/storage";
import { db } from "./db";
import { cvBytesMatch, type CvType } from "./classroomRules";
import { HttpError } from "./HttpError";
import { canTeach } from "./tutorRules";

// Backend only.
// "Approved tutor" here means a FULLY onboarded tutor: approved, trained (passed the free Desktop Publishing exam) and the
// one-time platform fee paid (or approved before these rules existed). Everything that lets a tutor create or publish
// (paid classes, courses, course videos, sample files, the Tutor Assistant) goes through this check on the server.
export async function isApprovedTutor(userId: number): Promise<boolean> {
  const row = await db
    .selectFrom("tutorApplications")
    .select(["status", "grandfathered", "trainingPassedAt", "feePaidAt"])
    .where("userId", "=", userId)
    .executeTakeFirst();
  return canTeach(row ?? null);
}

export async function requireApprovedTutor(userId: number): Promise<void> {
  if (!(await isApprovedTutor(userId))) {
    throw new HttpError(
      403,
      "Finish your tutor onboarding first: get approved, pass the free Introduction to Desktop Publishing exam, then pay the one-time platform fee. Open Classes, then Teach."
    );
  }
}

// 24-hour private link to a stored file (CVs are only ever shown to admins)
export async function signedPrivateUrl(key: string, expiresInSeconds = 86400): Promise<string | null> {
  const res = await getUrl({ visibility: "private", filename: key, expiresInSeconds });
  return res.ok ? res.url : null;
}

// Confirms the CV really arrived and really is a PDF/Word file. If the byte check itself can't run
// (network hiccup) we still accept: the file is private and only admins ever open it.
export async function assertCvUploaded(key: string, type: CvType): Promise<void> {
  const info = await getInfo({ visibility: "private", filename: key });
  if (!info.ok || !info.exists) throw new HttpError(400, "Your CV didn't finish uploading. Please try again.");
  let bytes: Uint8Array | null = null;
  try {
    const url = await signedPrivateUrl(key);
    if (url) {
      const res = await fetch(url, { headers: { Range: "bytes=0-7" } });
      if (res.ok || res.status === 206) bytes = new Uint8Array(await res.arrayBuffer());
    }
  } catch (e) {
    console.error("cv byte check skipped", e);
  }
  if (bytes && !cvBytesMatch(type, bytes)) {
    throw new HttpError(400, "That file isn't a valid CV. Please upload a PDF or Word document.");
  }
}