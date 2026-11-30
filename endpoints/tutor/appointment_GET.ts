import superjson from "superjson";
import { db } from "../../helpers/db";
import { APPOINTMENT_CODE_PATTERN } from "../../helpers/tutorRules";
import type { OutputType } from "./appointment_GET.schema";

// PUBLIC: anyone (a parent, a school) can check an appointment letter by its code. Only the name, subjects and dates are shown.
const json = (data: OutputType) => new Response(superjson.stringify(data), { headers: { "Content-Type": "application/json" } });

export async function handle(request: Request) {
  const code = (new URL(request.url).searchParams.get("code") ?? "").trim().toUpperCase();
  if (!APPOINTMENT_CODE_PATTERN.test(code)) return json({ valid: false });
  const row = await db
    .selectFrom("tutorApplications")
    .innerJoin("users", "users.id", "tutorApplications.userId")
    .select([
      "tutorApplications.appointmentCode",
      "tutorApplications.appointmentIssuedAt",
      "tutorApplications.trainingCertificateCode",
      "tutorApplications.subjects",
      "tutorApplications.feePaidAt",
      "users.displayName",
    ])
    .where("tutorApplications.appointmentCode", "=", code)
    .where("tutorApplications.status", "=", "approved")
    .where("tutorApplications.feePaidAt", "is not", null)
    .executeTakeFirst();
  if (!row || !row.appointmentIssuedAt) return json({ valid: false });
  return json({
    valid: true,
    code,
    tutorName: row.displayName,
    subjects: row.subjects,
    issuedAt: new Date(row.appointmentIssuedAt).toISOString(),
    certificateCode: row.trainingCertificateCode,
    certified: row.feePaidAt !== null,
    certifiedAt: row.feePaidAt ? new Date(row.feePaidAt).toISOString() : null,
  });
}
