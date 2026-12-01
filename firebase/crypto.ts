// Small crypto helpers built on the Web Crypto API (the Worker has no Node "crypto").
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const enc = (s: string) => new TextEncoder().encode(s);

export const sha256Hex = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc(s)));

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc(message)));
}

export const timingSafeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

export const randomHex = (bytes = 32): string => {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
};

// uniform whole number from min to max-1
export const randomInt = (min: number, max: number): number => {
  const range = max - min;
  const limit = Math.floor(0x1_0000_0000 / range) * range; // reject the uneven tail so every number is equally likely
  const b = new Uint32Array(1);
  do crypto.getRandomValues(b);
  while (b[0] >= limit);
  return min + (b[0] % range);
};
