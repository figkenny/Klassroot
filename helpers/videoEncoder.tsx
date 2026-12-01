import { Muxer, ArrayBufferTarget } from "mp4-muxer";

// Browser only. Turns pictures plus captions into one MP4 file using the phone/computer's own video encoder (WebCodecs).
// It runs much faster than the video's length (a slideshow is easy to encode), and nothing is uploaded until the admin posts it.
export type Slide = { image: CanvasImageSource; caption: string; seconds: number };

export const canBuildVideo = () => typeof window !== "undefined" && "VideoEncoder" in window && "VideoFrame" in window;

const chunkWords = (text: string, per = 12): string[] => {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i += per) out.push(words.slice(i, i + per).join(" "));
  return out.length ? out : [""];
};

const wrap = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] => {
  const lines: string[] = [];
  let line = "";
  for (const w of text.split(" ")) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
};

const drawCover = (ctx: CanvasRenderingContext2D, img: CanvasImageSource, w: number, h: number, zoom: number, panX: number, alpha: number) => {
  const iw = (img as HTMLImageElement).naturalWidth || (img as ImageBitmap).width || w;
  const ih = (img as HTMLImageElement).naturalHeight || (img as ImageBitmap).height || h;
  const base = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * base;
  const dh = ih * base;
  const dx = (w - dw) / 2 + panX * (dw - w);
  const dy = (h - dh) / 2;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.globalAlpha = 1;
};

export async function buildSlideshowVideo(args: {
  slides: Slide[];
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  onProgress?: (fraction: number) => void;
  isCancelled?: () => boolean;
}): Promise<Blob> {
  const { slides, width, height, fps, bitrate } = args;
  if (!canBuildVideo()) throw new Error("This browser can't build videos. Please use the latest Chrome or Edge on a computer or Android phone.");
  const codec = "avc1.42001f";
  const support = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate, framerate: fps });
  if (!support.supported) throw new Error("This browser can't encode video at this size. Please use the latest Chrome or Edge.");

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't start the video builder.");

  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: "avc", width, height }, fastStart: "in-memory" });
  let encodeError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encodeError = e;
    },
  });
  encoder.configure({ codec, width, height, bitrate, framerate: fps });

  const total = slides.reduce((n, s) => n + Math.round(s.seconds * fps), 0);
  const fadeFrames = Math.round(0.6 * fps);
  const fontPx = Math.round(height * 0.052);
  let frameNo = 0;

  for (let si = 0; si < slides.length; si++) {
    const slide = slides[si];
    const frames = Math.max(1, Math.round(slide.seconds * fps));
    const chunks = chunkWords(slide.caption);
    const zoomIn = si % 2 === 0;
    const pan = si % 3 === 0 ? 0.02 : si % 3 === 1 ? -0.02 : 0;
    for (let f = 0; f < frames; f++) {
      if (args.isCancelled?.()) {
        encoder.close();
        throw new Error("Cancelled");
      }
      if (encodeError) throw encodeError;
      const t = f / frames;
      const zoom = zoomIn ? 1 + 0.08 * t : 1.08 - 0.08 * t;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
      if (si > 0 && f < fadeFrames) {
        drawCover(ctx, slides[si - 1].image, width, height, 1.08, 0, 1);
        drawCover(ctx, slide.image, width, height, zoom, pan * t, f / fadeFrames);
      } else {
        drawCover(ctx, slide.image, width, height, zoom, pan * t, 1);
      }
      // caption bar
      const text = chunks[Math.min(chunks.length - 1, Math.floor(t * chunks.length))];
      if (text) {
        ctx.font = `700 ${fontPx}px system-ui, "Segoe UI", Roboto, sans-serif`;
        const lines = wrap(ctx, text, width * 0.86);
        const lh = fontPx * 1.3;
        const barH = lines.length * lh + fontPx * 0.9;
        const barY = height - barH - height * 0.04;
        ctx.fillStyle = "rgba(0,0,0,0.62)";
        ctx.beginPath();
        ctx.roundRect(width * 0.05, barY, width * 0.9, barH, fontPx * 0.5);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        lines.forEach((ln, i) => ctx.fillText(ln, width / 2, barY + fontPx * 0.45 + lh * (i + 0.5)));
      }
      const frame = new VideoFrame(canvas, { timestamp: Math.round((frameNo * 1_000_000) / fps), duration: Math.round(1_000_000 / fps) });
      encoder.encode(frame, { keyFrame: frameNo % (fps * 2) === 0 });
      frame.close();
      frameNo++;
      if (encoder.encodeQueueSize > 8) {
        while (encoder.encodeQueueSize > 2) await new Promise((r) => setTimeout(r, 4));
      }
      if (frameNo % 30 === 0) {
        args.onProgress?.(frameNo / total);
        await new Promise((r) => setTimeout(r, 0)); // let the page breathe
      }
    }
  }
  await encoder.flush();
  if (encodeError) throw encodeError;
  encoder.close();
  muxer.finalize();
  args.onProgress?.(1);
  return new Blob([muxer.target.buffer], { type: "video/mp4" });
}

export const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("A picture couldn't be loaded"));
    img.src = src;
  });
