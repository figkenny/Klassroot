import { createHash, createHmac, timingSafeEqual } from "crypto";

// Backend only. Signature checks exactly as described in each provider's official documentation.

export const safeEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a.toLowerCase());
  const y = Buffer.from(b.toLowerCase());
  return x.length === y.length && timingSafeEqual(x, y);
};

// For shared secrets (passwords): case-sensitive, constant-time.
export const safeEqualExact = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// BitLabs (https://developer.bitlabs.ai/docs/securing-callbacks-through-hashing):
// "&hash=" is always the LAST parameter. It is the hex SHA-1 HMAC, keyed with the App Secret, of the complete
// callback URL that was sent, without the "&hash=..." part. The URL must not be re-encoded before hashing.
export const splitBitlabsUrl = (fullUrl: string): { urlWithoutHash: string; hash: string } | null => {
  const idx = fullUrl.lastIndexOf("&hash=");
  if (idx === -1) return null;
  const hash = fullUrl.slice(idx + "&hash=".length);
  if (!/^[0-9a-fA-F]{40}$/.test(hash)) return null;
  return { urlWithoutHash: fullUrl.slice(0, idx), hash };
};

export const bitlabsHash = (url: string, secret: string): string =>
  createHmac("sha1", secret).update(url).digest("hex");

// Our server may see the request under a different host than the public one, so we try each
// plausible spelling of the URL BitLabs actually signed. Any exact match proves authenticity.
export const verifyBitlabs = (candidateUrls: string[], hash: string, secret: string): boolean =>
  candidateUrls.some((u) => safeEqual(bitlabsHash(u, secret), hash));

// Lootably (https://documentation.lootably.com/docs/postbacks):
// hash = SHA-256 of userID + ip + revenue + currencyReward + postbackSecret (values exactly as sent).
export const lootablyHash = (a: {
  userID: string;
  ip: string;
  revenue: string;
  currencyReward: string;
  secret: string;
}): string =>
  createHash("sha256").update(a.userID + a.ip + a.revenue + a.currencyReward + a.secret).digest("hex");

export const verifyLootably = (
  a: { userID: string; ip: string; revenue: string; currencyReward: string },
  hash: string,
  secret: string
): boolean => safeEqual(lootablyHash({ ...a, secret }), hash);