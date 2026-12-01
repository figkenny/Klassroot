// Session cookie for the Worker. Same cookie name and shape as the Floot version, so the pages keep working unchanged.
// The signing secret comes from the Worker's environment (JWT_SECRET), never from the code.
import { jwtVerify, SignJWT } from "jose";

export const SessionExpirationSeconds = 60 * 60 * 24 * 7; // 1 week
export const CookieName = "floot_built_app_session";

export interface Session {
  id: string;
  createdAt: number;
  lastAccessed: number;
}

export class NotAuthenticatedError extends Error {
  constructor(message?: string) {
    super(message ?? "Not authenticated");
    this.name = "NotAuthenticatedError";
  }
}

const key = (secret: string) => new TextEncoder().encode(secret);

export const randomSessionId = (): string => {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
};

export const readSessionCookie = async (request: Request, secret: string): Promise<Session> => {
  const header = request.headers.get("cookie") || "";
  let token = "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === CookieName) token = decodeURIComponent(part.slice(i + 1).trim());
  }
  if (!token) throw new NotAuthenticatedError();
  try {
    const { payload } = await jwtVerify(token, key(secret));
    return { id: payload.id as string, createdAt: payload.createdAt as number, lastAccessed: payload.lastAccessed as number };
  } catch {
    throw new NotAuthenticatedError();
  }
};

export const writeSessionCookie = async (response: Response, session: Session, secret: string): Promise<void> => {
  const token = await new SignJWT({ id: session.id, createdAt: session.createdAt, lastAccessed: session.lastAccessed })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(key(secret));
  response.headers.append("Set-Cookie", [`${CookieName}=${token}`, "HttpOnly", "Secure", "SameSite=Lax", "Path=/", `Max-Age=${SessionExpirationSeconds}`].join("; "));
};

export const clearSessionCookie = (response: Response) => {
  response.headers.append("Set-Cookie", [`${CookieName}=`, "HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=0"].join("; "));
};
