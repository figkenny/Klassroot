import { db } from "../../helpers/db";
import { getUserStats } from "../../helpers/getUserStats";
import { credibilityOf } from "../../helpers/kpEngine";
import { credibilityLevel } from "../../helpers/kpRules";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { publicName } from "../../helpers/publicName";
import { schema, type OutputType } from "./public_GET.schema";

// What other members can see. Email is never shown; location, skills and phone only if the owner allows it.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const user = await db
      .selectFrom("users")
      .select(["id", "displayName", "role", "accountType", "avatarUrl", "createdAt"])
      .where("id", "=", input.userId)
      .executeTakeFirst();
    if (!user) throw new HttpError(404, "That person was not found");

    const [profile, stats, reviews] = await Promise.all([
      db.selectFrom("userProfiles").selectAll().where("userId", "=", user.id).executeTakeFirst(),
      getUserStats(user.id),
      db
        .selectFrom("reviews")
        .innerJoin("users", "users.id", "reviews.reviewerId")
        .select(["reviews.rating", "reviews.comment", "reviews.createdAt", "users.displayName as reviewerName"])
        .where("reviews.revieweeId", "=", user.id)
        .orderBy("reviews.id", "desc")
        .limit(5)
        .execute(),
    ]);

    // an admin's profile is only a label to everyone else: no real name, username, phone or location
    const hideAdmin = user.role === "admin" && actor.role !== "admin";
    const showLocation = !hideAdmin && (profile?.showLocation ?? true);
    const showSkills = profile?.showSkills ?? true;
    const showPhone = !hideAdmin && (profile?.showPhone ?? false);

    const credibility = credibilityLevel(await credibilityOf(db, user.id)).name;

    return {
      credibilityLevel: credibility,
      id: user.id,
      displayName: publicName(user, actor.role),
      username: hideAdmin ? null : profile?.username ?? null,
      role: user.role,
      accountType: user.accountType,
      avatarUrl: hideAdmin ? null : user.avatarUrl,
      joinedAt: user.createdAt ? new Date(user.createdAt).toISOString() : null,
      bio: profile?.bio ?? null,
      occupation: profile?.occupation ?? null,
      experience: profile?.experience ?? null,
      languages: profile?.languages ?? null,
      state: showLocation ? profile?.state ?? null : null,
      location: showLocation ? profile?.location ?? null : null,
      skills: showSkills ? profile?.skills ?? null : null,
      phone: showPhone ? profile?.phone ?? null : null,
      stats: {
        certificates: stats.certificates,
        coursesEnrolled: stats.coursesEnrolled,
        classesJoined: stats.classesJoined,
        rating: stats.rating,
        reviewCount: stats.reviewCount,
      },
      reviews: reviews.map((r) => ({
        rating: r.rating,
        comment: r.comment,
        reviewerName: r.reviewerName,
        createdAt: new Date(r.createdAt).toISOString(),
      })),
    } satisfies OutputType;
  });
}