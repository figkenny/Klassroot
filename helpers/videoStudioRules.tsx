// Shared by the server and the Video studio screen: video lengths, how a video is cut into scenes, and size limits.
export const VIDEO_MINUTES = [2, 5, 10, 30] as const;
export type VideoMinutes = (typeof VIDEO_MINUTES)[number];

export const VIDEO_KINDS = ["educational", "campaign"] as const;
export type VideoKind = (typeof VIDEO_KINDS)[number];

// Each picture stays on screen for about 30 seconds while its caption is shown, so a 2-minute video has 4 pictures.
export const SCENE_SECONDS = 30;
export const WORDS_PER_SCENE = 70; // about 30 seconds of speech
export const SCENES_PER_BATCH = 10; // scenes the assistant writes in one request

export const sceneCount = (minutes: number) => Math.round((minutes * 60) / SCENE_SECONDS);

// Splits the scenes into batches of at most SCENES_PER_BATCH so no single request is too long.
export const sectionSizes = (minutes: number): number[] => {
  const total = sceneCount(minutes);
  const n = Math.ceil(total / SCENES_PER_BATCH);
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
};

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // the storage limit for one upload

// Picture size and bitrate so even a 30-minute video stays under the upload limit.
export const videoSettings = (minutes: number) => {
  const long = minutes > 10;
  const width = long ? 854 : 1280;
  const height = long ? 480 : 720;
  const seconds = minutes * 60;
  const bitrate = Math.min(1_500_000, Math.floor((85 * 1024 * 1024 * 8) / seconds));
  return { width, height, bitrate, fps: 15 };
};

export type VideoScene = { narration: string; imagePrompt: string };
