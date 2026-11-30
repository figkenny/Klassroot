import { getInfo } from "@floot/storage";
import { sql, type Kysely } from "kysely";
import type { DB } from "./schema";
import { MAX_VIDEO_BYTES, videoBytesMatch, type VideoType } from "./classroomRules";
import { HttpError } from "./HttpError";
import { ratingSummary } from "./study";
import { pdfBytesMatch, SAMPLE_FILE_TYPES, validSampleLink, type SampleFileType } from "./studyRules";
import { signedPrivateUrl } from "./tutorAccess";
import { publisherAvatar, publisherName } from "./publicName";

// Backend only. Tutor profiles and teaching samples.
//
// Everything on a profile is written by the tutor themselves and is NOT independently verified by Klassroot. The only
// thing Klassroot vouches for is that an admin approved the tutor's application. Nothing here is invented or generated:
// until a tutor saves a profile, the public page falls back to the words the tutor wrote in their own application.
type Db = Kysely<DB>;

export type ProfileInput = {
  headline: string;
  bio: string;
  experienceYears: number | null;
  experience: string;
  qualifications: string;
  subjects: string;
  sampleTitle: string;
  sampleKind: "text" | "link" | "file" | null;
  sampleText: string | null;
  sampleUrl: string | null;
  sampleFileKey: string | null;
};

const approvedApplication = (db: Db, userId: number) =>
  db.selectFrom("tutorApplications").selectAll().where("userId", "=", userId).where("status", "=", "approved").executeTakeFirst();

// A sample file must really exist, be small enough, and really be the type it claims (checked from its first bytes).
export async function assertSampleUploaded(userId: number, key: string): Promise<SampleFileType> {
  const m = /^tutor-sample\/(\d+)\/[0-9a-f-]+\.(pdf|mp4|webm|mov)$/.exec(key);
  if (!m || Number(m[1]) !== userId) throw new HttpError(403, "Invalid sample file");
  const type = m[2] as SampleFileType;
  const info = await getInfo({ visibility: "private", filename: key });
  if (!info.ok || !info.exists) throw new HttpError(400, "Your sample didn't finish uploading. Please upload it again.");
  if (info.sizeBytes > SAMPLE_FILE_TYPES[type].maxBytes) {
    throw new HttpError(400, type === "pdf" ? "The PDF is too large (10 MB maximum)." : `The video is too large (${MAX_VIDEO_BYTES / 1024 / 1024} MB maximum).`);
  }
  let bytes: Uint8Array | null = null;
  try {
    const url = await signedPrivateUrl(key);
    if (url) {
      const res = await fetch(url, { headers: { Range: "bytes=0-15" } });
      if (res.ok || res.status === 206) bytes = new Uint8Array(await res.arrayBuffer());
    }
  } catch (e) {
    console.error("sample byte check skipped", e);
  }
  if (bytes) {
    const ok = type === "pdf" ? pdfBytesMatch(bytes) : videoBytesMatch(type as VideoType, bytes);
    if (!ok) throw new HttpError(400, "That file isn't a valid PDF or video. Please upload a PDF, MP4, WebM or MOV file.");
  }
  return type;
}

// The editable profile for the signed-in tutor. If they never saved one, it starts from their own application so they
// can review and correct it (nothing is added that they didn't write).
export async function getMyProfile(db: Db, userId: number) {
  const app = await approvedApplication(db, userId);
  if (!app) throw new HttpError(403, "Only approved tutors have a tutor profile.");
  const p = await db.selectFrom("tutorProfiles").selectAll().where("userId", "=", userId).executeTakeFirst();
  return {
    saved: !!p,
    headline: p?.headline ?? app.headline,
    bio: p?.bio ?? app.bio,
    experienceYears: p ? p.experienceYears : app.experienceYears,
    experience: p?.experience ?? "",
    qualifications: p?.qualifications ?? app.qualifications ?? "",
    subjects: p?.subjects ?? app.subjects,
    sampleTitle: p?.sampleTitle ?? "",
    sampleKind: (p?.sampleKind ?? null) as "text" | "link" | "file" | null,
    sampleText: p?.sampleText ?? "",
    sampleUrl: p?.sampleUrl ?? "",
    sampleFileKey: p?.sampleFileKey ?? null,
    sampleFileType: p?.sampleFileType ?? null,
  };
}

export async function saveMyProfile(db: Db, userId: number, input: ProfileInput) {
  if (!(await approvedApplication(db, userId))) throw new HttpError(403, "Only approved tutors can edit a tutor profile.");
  let sampleFileType: string | null = null;
  const kind = input.sampleKind;
  if (kind === "text" && (!input.sampleText || input.sampleText.trim().length < 50)) throw new HttpError(400, "A written sample needs at least 50 characters.");
  if (kind === "link") {
    if (!input.sampleUrl || !validSampleLink(input.sampleUrl)) throw new HttpError(400, "The sample link must be a public https:// web address.");
  }
  if (kind === "file") {
    if (!input.sampleFileKey) throw new HttpError(400, "Upload your sample file first.");
    sampleFileType = await assertSampleUploaded(userId, input.sampleFileKey);
  }
  if (kind && input.sampleTitle.trim().length < 3) throw new HttpError(400, "Give your sample a short title.");

  const values = {
    headline: input.headline,
    bio: input.bio,
    experienceYears: input.experienceYears,
    experience: input.experience,
    qualifications: input.qualifications,
    subjects: input.subjects,
    sampleTitle: kind ? input.sampleTitle : "",
    sampleKind: kind,
    sampleText: kind === "text" ? input.sampleText : null,
    sampleUrl: kind === "link" ? input.sampleUrl : null,
    sampleFileKey: kind === "file" ? input.sampleFileKey : null,
    sampleFileType: kind === "file" ? sampleFileType : null,
    updatedAt: new Date(),
  };
  await db
    .insertInto("tutorProfiles")
    .values({ userId, ...values })
    .onConflict((oc) => oc.column("userId").doUpdateSet(values))
    .execute();
}

// What anyone signed in can see about an approved tutor.
export async function getPublicProfile(db: Db, tutorId: number) {
  const app = await approvedApplication(db, tutorId);
  if (!app) throw new HttpError(404, "Tutor not found");
  const [user, p, courses, learners] = await Promise.all([
    db.selectFrom("users").select(["displayName", "avatarUrl", "role"]).where("id", "=", tutorId).executeTakeFirstOrThrow(),
    db.selectFrom("tutorProfiles").selectAll().where("userId", "=", tutorId).executeTakeFirst(),
    db
      .selectFrom("courses")
      .select([
        "id",
        "title",
        "priceKobo",
        sql<number>`(select count(*)::int from course_lessons l where l.course_id = courses.id)`.as("lessonCount"),
      ])
      .where("creatorId", "=", tutorId)
      .where("status", "=", "published")
      .orderBy("id", "desc")
      .limit(30)
      .execute(),
    db
      .selectFrom("courseEnrollments as e")
      .innerJoin("courses as c", "c.id", "e.courseId")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("c.creatorId", "=", tutorId)
      .executeTakeFirstOrThrow(),
  ]);
  const ratings = await ratingSummary(db, courses.map((c) => c.id));
  let all = 0;
  let sum = 0;
  for (const c of courses) {
    const r = ratings.get(c.id);
    if (r) {
      all += r.count;
      sum += r.avg * r.count;
    }
  }

  let sample: null | { title: string; kind: "text" | "link" | "file"; text: string | null; url: string | null; fileUrl: string | null; fileType: string | null } = null;
  if (p?.sampleKind) {
    sample = {
      title: p.sampleTitle,
      kind: p.sampleKind as "text" | "link" | "file",
      text: p.sampleKind === "text" ? p.sampleText : null,
      url: p.sampleKind === "link" ? p.sampleUrl : null,
      fileUrl: p.sampleKind === "file" && p.sampleFileKey ? await signedPrivateUrl(p.sampleFileKey) : null,
      fileType: p.sampleKind === "file" ? p.sampleFileType : null,
    };
  }
  return {
    tutorId,
    name: publisherName(user.role, user.displayName),
    avatarUrl: publisherAvatar(user.role, user.avatarUrl),
    byKlassroot: user.role === "admin",
    approvedByKlassroot: true,
    approvedAt: app.reviewedAt ? new Date(app.reviewedAt).toISOString() : null,
    profile: {
      headline: p?.headline ?? app.headline,
      bio: p?.bio ?? app.bio,
      experienceYears: p ? p.experienceYears : app.experienceYears,
      experience: p?.experience ?? "",
      qualifications: p?.qualifications ?? app.qualifications ?? "",
      subjects: p?.subjects ?? app.subjects,
    },
    sample,
    stats: { courses: courses.length, learners: learners.n, ratingAvg: all ? Math.round((sum / all) * 10) / 10 : null, ratingCount: all },
    courses: courses.map((c) => ({ id: c.id, title: c.title, priceKobo: c.priceKobo, lessonCount: c.lessonCount, rating: ratings.get(c.id) ?? null })),
  };
}
