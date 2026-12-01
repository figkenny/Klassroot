// Member profiles: my profile, the public view, edits, picture, and the numbers shown on a profile.
import { HttpError } from "../helpers/HttpError";
import { credibilityLevel } from "../helpers/kpRules";
import { getUsers, getAliases, shownAvatar, shownName } from "./aliases";
import type { UserDoc } from "./auth";
import { C } from "./collections";
import type { Ctx } from "./context";
import { getInfo, publicUrl, readBytes, uploadSlot } from "./storage";

type Actor = { id: number; role: string; displayName: string; email: string; accountType: string };
type ProfileDoc = { userId: number; username: string | null; phone: string | null; state: string | null; location: string | null; bio: string | null; occupation: string | null; experience: string | null; skills: string | null; languages: string | null; showLocation: boolean; showSkills: boolean; showPhone: boolean; updatedAt: Date };
type ReviewDoc = { id: number; reviewerId: number; revieweeId: number; rating: number; comment: string; createdAt: Date };
const EARNING_KINDS = ["task_earning", "classroom_earning", "course_earning", "offer_reward", "referral_reward", "quiz_prize", "job_earning"];

// Public-safe numbers shown on profiles (also used by the admin member view).
export async function getUserStats(ctx: Ctx, userId: number) {
  const [certs, courses, classes, rev, earned] = await Promise.all([
    ctx.fs.aggregate(C.certificates, { where: [["studentId", "==", userId]] }, [{ alias: "n", count: true }]),
    ctx.fs.aggregate(C.courseEnrollments, { where: [["studentId", "==", userId]] }, [{ alias: "n", count: true }]),
    ctx.fs.aggregate(C.classEnrollments, { where: [["studentId", "==", userId]] }, [{ alias: "n", count: true }]),
    ctx.fs.aggregate("reviews", { where: [["revieweeId", "==", userId]] }, [{ alias: "n", count: true }, { alias: "sum", sumField: "rating" }]),
    ctx.fs.aggregate(C.ledger, { where: [["userId", "==", userId], ["kind", "in", EARNING_KINDS]] }, [{ alias: "total", sumField: "amountKobo" }]),
  ]);
  return {
    certificates: certs.n, coursesEnrolled: courses.n, classesJoined: classes.n,
    rating: rev.n === 0 ? null : Math.round((rev.sum / rev.n) * 10) / 10, reviewCount: rev.n, totalEarnedKobo: earned.total,
  };
}

// Credibility points are written by the points (KP) engine; until then everyone has none.
export const credibilityOf = async (ctx: Ctx, userId: number) => (await ctx.fs.aggregate("kpCredibility", { where: [["userId", "==", userId]] }, [{ alias: "v", sumField: "points" }])).v;

const getProfile = async (ctx: Ctx, userId: number) => (await ctx.fs.get<ProfileDoc>(`userProfiles/${userId}`))?.data;
const joined = (u: UserDoc) => { const c = (u as unknown as { createdAt?: Date }).createdAt; return c ? new Date(c).toISOString() : null; };

export async function myProfile(ctx: Ctx, actor: Actor) {
  const [user, p, stats] = await Promise.all([ctx.fs.get<UserDoc>(`${C.users}/${actor.id}`), getProfile(ctx, actor.id), getUserStats(ctx, actor.id)]);
  if (!user) throw new HttpError(404, "Account not found");
  return {
    id: actor.id, displayName: user.data.displayName, email: user.data.email, role: user.data.role, accountType: user.data.accountType, avatarUrl: user.data.avatarUrl ?? null, joinedAt: joined(user.data),
    username: p?.username ?? "", phone: p?.phone ?? "", state: p?.state ?? "", location: p?.location ?? "", bio: p?.bio ?? "", occupation: p?.occupation ?? "", experience: p?.experience ?? "", skills: p?.skills ?? "", languages: p?.languages ?? "",
    showLocation: p?.showLocation ?? true, showSkills: p?.showSkills ?? true, showPhone: p?.showPhone ?? false, stats,
  };
}

// What other members can see. Email is never shown; location, skills and phone only if the owner allows it.
export async function publicProfile(ctx: Ctx, actor: { id: number; role: string }, userId: number) {
  const user = (await ctx.fs.get<UserDoc>(`${C.users}/${userId}`))?.data;
  if (!user || user.removedAt) throw new HttpError(404, "That person was not found");
  const [p, stats, revs, cred, aliases] = await Promise.all([
    getProfile(ctx, userId), getUserStats(ctx, userId),
    ctx.fs.query<ReviewDoc>("reviews", { where: [["revieweeId", "==", userId]], orderBy: [["id", "desc"]], limit: 5 }),
    credibilityOf(ctx, userId), getAliases(ctx, [userId]),
  ]);
  const reviewers = await getUsers(ctx, revs.map((r) => r.data.reviewerId));
  const hideAdmin = user.role === "admin" && actor.role !== "admin";
  const showLocation = !hideAdmin && (p?.showLocation ?? true), showSkills = p?.showSkills ?? true, showPhone = !hideAdmin && (p?.showPhone ?? false);
  return {
    credibilityLevel: credibilityLevel(cred).name, id: user.id, displayName: shownName(aliases, user, actor.role), username: hideAdmin ? null : p?.username ?? null, role: user.role, accountType: user.accountType,
    avatarUrl: hideAdmin ? null : shownAvatar(aliases, user, actor.role), joinedAt: joined(user), bio: p?.bio ?? null, occupation: p?.occupation ?? null, experience: p?.experience ?? null, languages: p?.languages ?? null,
    state: showLocation ? p?.state ?? null : null, location: showLocation ? p?.location ?? null : null, skills: showSkills ? p?.skills ?? null : null, phone: showPhone ? p?.phone ?? null : null,
    stats: { certificates: stats.certificates, coursesEnrolled: stats.coursesEnrolled, classesJoined: stats.classesJoined, rating: stats.rating, reviewCount: stats.reviewCount },
    reviews: revs.map((r) => ({ rating: r.data.rating, comment: r.data.comment, reviewerName: reviewers.get(r.data.reviewerId)?.displayName ?? "Member", createdAt: new Date(r.data.createdAt).toISOString() })),
  };
}

type UpdateInput = { displayName: string; username: string; phone: string; state: string; location: string; bio: string; occupation: string; experience: string; skills: string; languages: string; showLocation: boolean; showSkills: boolean; showPhone: boolean };
// usernames/{lowercase name} is a claim document, so two people can never hold the same name.
export async function updateProfile(ctx: Ctx, actor: { id: number }, input: UpdateInput) {
  await ctx.fs.transaction(async (tx) => {
    const old = (await tx.get<ProfileDoc>(`userProfiles/${actor.id}`))?.data;
    const oldName = old?.username ?? null;
    const name = input.username || null;
    if (name && name !== oldName) {
      const claim = await tx.get<{ userId: number }>(`usernames/${name}`);
      if (claim && claim.data.userId !== actor.id) throw new HttpError(409, "That username is already taken");
      tx.write({ type: "set", path: `usernames/${name}`, data: { userId: actor.id } });
    }
    if (oldName && oldName !== name) tx.write({ type: "delete", path: `usernames/${oldName}` });
    const { displayName, ...rest } = input;
    tx.write({ type: "set", path: `userProfiles/${actor.id}`, data: { userId: actor.id, username: name, phone: rest.phone || null, state: rest.state || null, location: rest.location || null, bio: rest.bio || null, occupation: rest.occupation || null, experience: rest.experience || null, skills: rest.skills || null, languages: rest.languages || null, showLocation: rest.showLocation, showSkills: rest.showSkills, showPhone: rest.showPhone, updatedAt: new Date() } satisfies ProfileDoc });
    tx.write({ type: "update", path: `${C.users}/${actor.id}`, data: { displayName, updatedAt: new Date() } });
  });
  return { ok: true as const };
}

export async function avatarSave(ctx: Ctx, actor: { id: number }, photoKey: string) {
  if (!photoKey.startsWith(`avatars/${actor.id}/`)) throw new HttpError(403, "Invalid picture");
  const info = await getInfo(ctx, { visibility: "public", filename: photoKey });
  if (!info.exists) throw new HttpError(400, "The picture didn't finish uploading. Please try again.");
  if (info.sizeBytes > 1024 * 1024) throw new HttpError(400, "That picture is too large.");
  // real JPEG images only (checked by the file's first bytes, not its name)
  const b = await readBytes(ctx, { visibility: "public", filename: photoKey }, 3);
  if (b && !(b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) throw new HttpError(400, "That file is not a valid picture.");
  const avatarUrl = publicUrl(photoKey);
  await ctx.fs.commit([{ type: "update", path: `${C.users}/${actor.id}`, data: { avatarUrl } }]);
  return { avatarUrl };
}
export async function avatarRemove(ctx: Ctx, actor: { id: number }) {
  await ctx.fs.commit([{ type: "update", path: `${C.users}/${actor.id}`, data: { avatarUrl: null } }]);
  return { ok: true as const };
}

// The browser crops the picture to a small JPEG, then uploads it straight to storage.
export async function avatarUploadSlot(ctx: Ctx, actor: { id: number }, sizeBytes: number) {
  const photoKey = `avatars/${actor.id}/${crypto.randomUUID()}.jpg`;
  const res = await uploadSlot(ctx, { visibility: "public", filename: photoKey, contentType: "image/jpeg", sizeBytes });
  if (!res.ok) throw new HttpError(500, "Could not start the upload. Please try again.");
  return { presignedUrl: res.presignedUrl, headers: res.headers, photoKey };
}
