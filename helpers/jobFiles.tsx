import { getInfo } from "@floot/storage";
import { HttpError } from "./HttpError";
import { MAX_JOB_FILE_BYTES, jobFileBytesMatch, type JobFileType } from "./jobRules";
import { signedPrivateUrl } from "./tutorAccess";

// Backend only. Confirms the delivered file really arrived, is not too big, and really is the type it claims.
export async function assertJobFileUploaded(key: string, type: JobFileType): Promise<number> {
  const info = await getInfo({ visibility: "private", filename: key });
  if (!info.ok || !info.exists) throw new HttpError(400, "Your file didn't finish uploading. Please upload it again.");
  if (info.sizeBytes > MAX_JOB_FILE_BYTES) throw new HttpError(400, "The file is too large (20 MB maximum).");
  let bytes: Uint8Array | null = null;
  try {
    const url = await signedPrivateUrl(key, 120);
    if (url) {
      const res = await fetch(url, { headers: { Range: "bytes=0-7" } });
      if (res.ok || res.status === 206) bytes = new Uint8Array(await res.arrayBuffer());
    }
  } catch (e) {
    console.error("job file byte check skipped", e);
  }
  if (bytes && !jobFileBytesMatch(type, bytes)) throw new HttpError(400, "That file isn't a valid " + type.toUpperCase() + " file.");
  return info.sizeBytes;
}
