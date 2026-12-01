import { db } from "../../helpers/db";
import { getUserStats } from "../../helpers/getUserStats";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./me_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const [user, profile, stats] = await Promise.all([
      db.selectFrom("users").select(["avatarUrl", "createdAt"]).where("id", "=", actor.id).executeTakeFirstOrThrow(),
      db.selectFrom("userProfiles").selectAll().where("userId", "=", actor.id).executeTakeFirst(),
      getUserStats(actor.id),
    ]);
    return {
      id: actor.id,
      displayName: actor.displayName,
      email: actor.email,
      role: actor.role,
      accountType: actor.accountType,
      avatarUrl: user.avatarUrl,
      joinedAt: user.createdAt ? new Date(user.createdAt).toISOString() : null,
      username: profile?.username ?? "",
      phone: profile?.phone ?? "",
      state: profile?.state ?? "",
      location: profile?.location ?? "",
      bio: profile?.bio ?? "",
      occupation: profile?.occupation ?? "",
      experience: profile?.experience ?? "",
      skills: profile?.skills ?? "",
      languages: profile?.languages ?? "",
      showLocation: profile?.showLocation ?? true,
      showSkills: profile?.showSkills ?? true,
      showPhone: profile?.showPhone ?? false,
      stats,
    } satisfies OutputType;
  });
}