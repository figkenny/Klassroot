// "Private identity": the admin can give a member a public alias. Other members then see the alias and no profile photo.
import { publicAvatar, publicName } from "../helpers/publicName";
import type { UserDoc } from "./auth";
import { C } from "./collections";
import type { Ctx } from "./context";

export async function getAliases(ctx: Ctx, ids: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  await Promise.all(Array.from(new Set(ids)).map(async (id) => {
    const a = await ctx.fs.get<{ alias: string }>(`staffAliases/${id}`);
    if (a) out.set(id, a.data.alias);
  }));
  return out;
}
type Who = { id: number; role: string; displayName: string; avatarUrl?: string | null };
export const shownName = (aliases: Map<number, string>, u: Who, viewerRole: string): string =>
  viewerRole !== "admin" && aliases.has(u.id) ? (aliases.get(u.id) as string) : publicName(u, viewerRole);
export const shownAvatar = (aliases: Map<number, string>, u: Who, viewerRole: string): string | null =>
  viewerRole !== "admin" && aliases.has(u.id) ? null : publicAvatar({ role: u.role, avatarUrl: u.avatarUrl ?? null }, viewerRole);

// Several users at once, by ID (missing ones are left out).
export async function getUsers(ctx: Ctx, ids: number[]): Promise<Map<number, UserDoc>> {
  const out = new Map<number, UserDoc>();
  await Promise.all(Array.from(new Set(ids)).map(async (id) => {
    const u = await ctx.fs.get<UserDoc>(`${C.users}/${id}`);
    if (u) out.set(id, u.data);
  }));
  return out;
}

// Lagos has no daylight saving (always UTC+1), so "today" and "this month" start at fixed UTC offsets.
export function lagosStarts(now = new Date()) {
  const lagos = new Date(now.getTime() + 3600_000);
  const day = Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate()) - 3600_000;
  const month = Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), 1) - 3600_000;
  return { today: new Date(day), month: new Date(month) };
}
