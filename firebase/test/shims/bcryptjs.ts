// TEST ONLY: stands in for bcryptjs (a salted-hash stand-in with the same hash/compare shape).
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
export const hash = async (pw: string, _rounds: number) => `shim$${await sha(pw)}`;
export const compare = async (pw: string, h: string) => h === `shim$${await sha(pw)}`;
