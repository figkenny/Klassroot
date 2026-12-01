// The "what is 2 + 5?" sign-up question. Stateless: signed with the server secret, expires after 10 minutes.
import { hmacSha256Hex, randomInt, timingSafeEqual } from "./crypto";

const TTL_MS = 10 * 60 * 1000;
const sign = (secret: string, payload: string) => hmacSha256Hex(secret, `signup-check:${payload}`);

export async function newSignupCheck(secret: string, now = Date.now()) {
  const a = randomInt(1, 10);
  const b = randomInt(1, 10);
  const payload = `${a}.${b}.${now + TTL_MS}`;
  return { question: `${a} + ${b}`, token: `${payload}.${await sign(secret, payload)}` };
}

export async function checkSignupAnswer(secret: string, token: string | undefined, answer: string | undefined, now = Date.now()): Promise<"ok" | "missing" | "expired" | "wrong"> {
  if (!token || answer === undefined || answer.trim() === "") return "missing";
  const parts = token.split(".");
  if (parts.length !== 4) return "wrong";
  const [a, b, exp, sig] = parts;
  if (!timingSafeEqual(sig, await sign(secret, `${a}.${b}.${exp}`))) return "wrong";
  if (Number(exp) < now) return "expired";
  return Number(answer.trim()) === Number(a) + Number(b) ? "ok" : "wrong";
}
