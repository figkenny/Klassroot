import { toast } from "sonner";

// Browser side helpers for sharing a picture ("banner") together with a link, or just the link.

export const copyText = async (text: string, done = "Copied") => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Couldn't copy. Please copy it by hand.");
  }
};

export const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

export const fetchImageBlob = async (src: string): Promise<Blob> => {
  const res = await fetch(src);
  if (!res.ok) throw new Error("Couldn't load the picture");
  return res.blob();
};

const extFor = (type: string) => (type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png");

// Opens the phone's share sheet with the picture AND the text (which carries the link).
// Where the browser can't share files, the picture is saved and the text copied so it can be pasted with it.
export const shareBanner = async (blob: Blob, name: string, text: string, title: string) => {
  const file = new File([blob], `${name}.${extFor(blob.type)}`, { type: blob.type || "image/png" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text, title });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  downloadBlob(blob, file.name);
  await copyText(text, "Picture saved. Your message and link are copied, so paste them with the picture.");
};

export const shareLinkOnly = async (link: string, text: string, title: string) => {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url: link });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  await copyText(link, "Link copied");
};

export const whatsappUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
