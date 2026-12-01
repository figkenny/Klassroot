import { createHmac, randomInt, timingSafeEqual } from "crypto";

// Backend only. A tiny "what is 2 + 5?" question that must be answered to sign up.
// Stateless: the question is signed with the server secret and expires after 10 minutes, so nothing is stored.
const TTL_MS = 10 * 60 * 1000;

const sign = (payload: string) => createHmac("sha256", process.env.JWT_SECRET ?? "dev-secret").update(`signup-check:${payload}`).digest("hex");

export function newSignupCheck(now = Date.now()) {
  const a = randomInt(1, 10);
  const b = randomInt(1, 10);
  const exp = now + TTL_MS;
  const payload = `${a}.${b}.${exp}`;
  return { question: `${a} + ${b}`, token: `${payload}.${sign(payload)}` };
}

export function checkSignupAnswer(token: string | undefined, answer: string | undefined, now = Date.now()): "ok" | "missing" | "expired" | "wrong" {
  if (!token || answer === undefined || answer.trim() === "") return "missing";
  const parts = token.split(".");
  if (parts.length !== 4) return "wrong";
  const [a, b, exp, sig] = parts;
  const expected = sign(`${a}.${b}.${exp}`);
  const x = Buffer.from(sig);
  const y = Buffer.from(expected);
  if (x.length !== y.length || !timingSafeEqual(x, y)) return "wrong";
  if (Number(exp) < now) return "expired";
  return Number(answer.trim()) === Number(a) + Number(b) ? "ok" : "wrong";
}
