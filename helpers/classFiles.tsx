import { getInfo } from "@floot/storage";
import { CLASS_PDF_MAX_BYTES, type ClassFileType } from "./classroomRules";
import { HttpError } from "./HttpError";
import { pdfBytesMatch } from "./studyRules";
import { signedPrivateUrl } from "./tutorAccess";
import { assertVideoUploaded } from "./videoAccess";

// Backend only. Confirms a file a tutor attached really arrived and really is what it claims to be.
export async function assertClassFileUploaded(key: string, type: ClassFileType): Promise<void> {
  if (type !== "pdf") return assertVideoUploaded(key);
  const info = await getInfo({ visibility: "private", filename: key });
  if (!info.ok || !info.exists) throw new HttpError(400, "A PDF didn't finish uploading. Please upload it again.");
  if (info.sizeBytes > CLASS_PDF_MAX_BYTES) throw new HttpError(400, "A PDF is too large (10 MB maximum).");
  let bytes: Uint8Array | null = null;
  try {
    const url = await signedPrivateUrl(key, 120);
    if (url) {
      const res = await fetch(url, { headers: { Range: "bytes=0-7" } });
      if (res.ok || res.status === 206) bytes = new Uint8Array(await res.arrayBuffer());
    }
  } catch (e) {
    console.error("pdf byte check skipped", e);
  }
  if (bytes && !pdfBytesMatch(bytes)) throw new HttpError(400, "One of the files isn't a valid PDF.");
}
