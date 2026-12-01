import superjson from "superjson";
import { db } from "../../helpers/db";
import { CERT_CODE_PATTERN } from "../../helpers/courseRules";
import type { OutputType } from "./verify_GET.schema";

// PUBLIC: anyone (an employer, a school) can check a certificate code. Only unlocked (fully paid)
// certificates are shown, and only the name, course, score and date are revealed.
const json = (data: OutputType) => new Response(superjson.stringify(data), { headers: { "Content-Type": "application/json" } });

export async function handle(request: Request) {
  const code = (new URL(request.url).searchParams.get("code") ?? "").trim().toUpperCase();
  if (!CERT_CODE_PATTERN.test(code)) return json({ valid: false });
  const row = await db
    .selectFrom("certificates")
    .innerJoin("courseEnrollments", "courseEnrollments.id", "certificates.enrollmentId")
    .innerJoin("courses", "courses.id", "certificates.courseId")
    .select([
      "certificates.code",
      "certificates.studentName",
      "certificates.courseTitle",
      "certificates.scorePercent",
      "certificates.issuedAt",
      "courseEnrollments.certificatePaid",
      "courses.certificateFeeKobo",
    ])
    .where("certificates.code", "=", code)
    .executeTakeFirst();
  if (!row || !(row.certificatePaid || row.certificateFeeKobo === 0)) return json({ valid: false });
  return json({
    valid: true,
    code: row.code,
    studentName: row.studentName,
    courseTitle: row.courseTitle,
    scorePercent: row.scorePercent,
    issuedAt: new Date(row.issuedAt).toISOString(),
  });
}