import { postChatPhotoUpload } from "../endpoints/chat/photo_upload_POST.schema";
import { postChatVideoUpload, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS } from "../endpoints/chat/video_upload_POST.schema";
import { compressImage } from "./compressImage";

export const CHAT_ACCEPT = "image/*,video/mp4,video/webm,video/quicktime";

const put = async (url: string, headers: Record<string, string>, body: Blob) => {
  const r = await fetch(url, { method: "PUT", headers, body });
  if (!r.ok) throw new Error("The upload failed. Check your connection and try again.");
};

export async function uploadPhoto(file: File): Promise<string> {
  const blob = await compressImage(file);
  const slot = await postChatPhotoUpload({ sizeBytes: blob.size });
  await put(slot.presignedUrl, slot.headers, blob);
  return slot.photoKey;
}

// Takes a few frames spread through the video and joins them into one picture, so the server can check it for adult content.
async function frameSheet(file: File): Promise<{ blob: Blob; seconds: number }> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("This video can't be read. Try an MP4 video."));
    });
    const seconds = video.duration;
    if (!isFinite(seconds) || seconds <= 0) throw new Error("This video can't be read. Try an MP4 video.");
    if (seconds > MAX_VIDEO_SECONDS) throw new Error(`Videos can be at most ${MAX_VIDEO_SECONDS} seconds long.`);

    const cell = 512;
    const canvas = document.createElement("canvas");
    canvas.width = cell * 2;
    canvas.height = cell * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not check the video");
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const points = [0.05, 0.35, 0.65, 0.92];
    for (let i = 0; i < points.length; i++) {
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error("This video can't be checked. Try an MP4 video.")), 8000);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.currentTime = Math.min(seconds - 0.05, seconds * points[i]);
      });
      const vw = video.videoWidth || cell;
      const vh = video.videoHeight || cell;
      const scale = Math.min(cell / vw, cell / vh);
      const w = vw * scale;
      const h = vh * scale;
      const x = (i % 2) * cell + (cell - w) / 2;
      const y = Math.floor(i / 2) * cell + (cell - h) / 2;
      ctx.drawImage(video, x, y, w, h);
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not check the video"))), "image/jpeg", 0.8),
    );
    return { blob, seconds };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadVideo(file: File): Promise<{ videoKey: string; scanKey: string }> {
  if (file.size > MAX_VIDEO_BYTES) throw new Error("Video is too large (40 MB at most).");
  const type = file.type === "video/quicktime" || file.type === "video/webm" ? file.type : "video/mp4";
  const { blob } = await frameSheet(file);
  const scanSlot = await postChatPhotoUpload({ sizeBytes: blob.size });
  await put(scanSlot.presignedUrl, scanSlot.headers, blob);
  const slot = await postChatVideoUpload({ sizeBytes: file.size, contentType: type as "video/mp4" | "video/webm" | "video/quicktime" });
  await put(slot.presignedUrl, slot.headers, file);
  return { videoKey: slot.videoKey, scanKey: scanSlot.photoKey };
}

export type PreparedMedia = { photoKey?: string; videoKey?: string; scanKey?: string };

export async function uploadChatMedia(file: File): Promise<PreparedMedia> {
  if (file.type.startsWith("video/")) return uploadVideo(file);
  return { photoKey: await uploadPhoto(file) };
}
