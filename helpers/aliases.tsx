import { db } from "./db";
import { publicAvatar, publicName } from "./publicName";

// Backend only. "Private identity": the admin can give a member (for example a customer service representative or a
// Finance Department worker) a public alias. Other members then see the alias and no profile photo, like any ordinary
// member. Admins always see the real name.

export async function getAliases(ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db.selectFrom("staffAliases").select(["userId", "alias"]).where("userId", "in", Array.from(new Set(ids))).execute();
  return new Map(rows.map((r) => [r.userId, r.alias]));
}

type Who = { id: number; role: string; displayName: string; avatarUrl?: string | null };

// The name this viewer should see
export const shownName = (aliases: Map<number, string>, u: Who, viewerRole: string): string =>
  viewerRole !== "admin" && aliases.has(u.id) ? (aliases.get(u.id) as string) : publicName(u, viewerRole);

// The photo this viewer should see (none for someone with a private identity)
export const shownAvatar = (aliases: Map<number, string>, u: Who, viewerRole: string): string | null =>
  viewerRole !== "admin" && aliases.has(u.id) ? null : publicAvatar({ role: u.role, avatarUrl: u.avatarUrl ?? null }, viewerRole);
