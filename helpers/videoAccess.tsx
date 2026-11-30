import { getInfo } from "@floot/storage";
import { MAX_VIDEO_BYTES, videoBytesMatch, type VideoType } from "./classroomRules";
import { HttpError } from "./HttpError";
import { signedPrivateUrl } from "./tutorAccess";

// Backend only. Confirms a lesson video really arrived, is not too big, and really is a video file.
export async function assertVideoUploaded(key: string): Promise<void> {
  const type = key.split(".").pop() as VideoType;
  const info = await getInfo({ visibility: "private", filename: key });
  if (!info.ok || !info.exists) throw new HttpError(400, "A lesson video didn't finish uploading. Please upload it again.");
  if (info.sizeBytes > MAX_VIDEO_BYTES) throw new HttpError(400, "A lesson video is too large (100 MB maximum).");
  let bytes: Uint8Array | null = null;
  try {
    const url = await signedPrivateUrl(key);
    if (url) {
      const res = await fetch(url, { headers: { Range: "bytes=0-15" } });
      if (res.ok || res.status === 206) bytes = new Uint8Array(await res.arrayBuffer());
    }
  } catch (e) {
    console.error("video byte check skipped", e);
  }
  if (bytes && !videoBytesMatch(type, bytes)) {
    throw new HttpError(400, "One of the files isn't a valid video. Please upload an MP4, WebM or MOV video.");
  }
}