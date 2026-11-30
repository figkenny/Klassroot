import { getUrl } from "@floot/storage";

// Backend only. Chat photos live in private storage; this mints a read link that
// lasts 24 hours. Messages are re-signed every time they are loaded.
export async function getChatPhotoUrl(photoKey: string | null): Promise<string | null> {
  if (!photoKey) return null;
  const res = await getUrl({ visibility: "private", filename: photoKey, expiresInSeconds: 86400 });
  return res.ok ? res.url : null;
}