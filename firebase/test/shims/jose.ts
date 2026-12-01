// TEST ONLY: stands in for jose's HS256 sign and verify.
const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | string) => { const u = typeof b === "string" ? enc.encode(b) : new Uint8Array(b); let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64 = (s: string) => atob(s.replace(/-/g, "+").replace(/_/g, "/"));
const hmac = async (key: Uint8Array, data: string) => crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), enc.encode(data));
export class SignJWT {
  private payload: Record<string, unknown>; private exp = 0;
  constructor(p: Record<string, unknown>) { this.payload = { ...p }; }
  setProtectedHeader(_h: unknown) { return this; }
  setIssuedAt() { this.payload.iat = Math.floor(Date.now() / 1000); return this; }
  setExpirationTime(t: string) { this.exp = Math.floor(Date.now() / 1000) + (parseInt(t, 10) || 1) * 86400; this.payload.exp = this.exp; return this; }
  async sign(key: Uint8Array) { const body = `${b64(JSON.stringify({ alg: "HS256" }))}.${b64(JSON.stringify(this.payload))}`; return `${body}.${b64(await hmac(key, body))}`; }
}
export const jwtVerify = async (token: string, key: Uint8Array) => {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s || b64(await hmac(key, `${h}.${p}`)) !== s) throw new Error("bad token");
  const payload = JSON.parse(unb64(p));
  if (payload.exp && payload.exp < Date.now() / 1000) throw new Error("expired");
  return { payload };
};
