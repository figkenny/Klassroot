import { schema as tutorApplySchema } from "../../endpoints/tutor/apply_POST.schema";
import { schema as tutorCvUploadSchema } from "../../endpoints/tutor/cv_upload_POST.schema";
import { schema as tutorProfileGetSchema } from "../../endpoints/tutor/profile_GET.schema";
import { schema as tutorProfileSaveSchema } from "../../endpoints/tutor/profile_POST.schema";
import { schema as tutorSampleUploadSchema } from "../../endpoints/tutor/sample_upload_POST.schema";
import superjson from "superjson";
import { appointmentLookup, applyAsTutor, cvUploadSlot, myTutorProfile, payTutorFee, publicTutorProfile, sampleUploadSlot, saveTutorProfile, startTraining, tutorStatus } from "../tutor";
import type { Ctx } from "../context";
import { runEndpoint } from "../runEndpoint";
import { HttpError } from "../../helpers/HttpError";
import { TUTOR_GUIDES } from "../tutorGuides";
import { isApprovedTutor } from "../tutorTraining";

export const tutorApply = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "worker", schema: tutorApplySchema }, (a, i) => applyAsTutor(ctx, a, i));
export const tutorStatusEp = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (a) => tutorStatus(ctx, a));
export const tutorCvUpload = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "worker", schema: tutorCvUploadSchema }, (a, i) => cvUploadSlot(ctx, a, i));
export const tutorTrainingStart = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "worker" }, (a) => startTraining(ctx, a));
export const tutorFeePay = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "worker" }, (a) => payTutorFee(ctx, a));
export const tutorMyProfile = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (a) => myTutorProfile(ctx, a));
export const tutorProfileGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: tutorProfileGetSchema }, (a, i) => publicTutorProfile(ctx, i.id));
export const tutorProfileSave = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: tutorProfileSaveSchema }, (a, i) => saveTutorProfile(ctx, a, i));
export const tutorSampleUpload = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: tutorSampleUploadSchema }, (a, i) => sampleUploadSlot(ctx, a, i));
// PUBLIC: anyone can check an appointment letter by its code.
export async function tutorAppointment(request: Request, ctx: Ctx): Promise<Response> {
  const code = new URL(request.url).searchParams.get("code") ?? "";
  return new Response(superjson.stringify(await appointmentLookup(ctx, code)), { headers: { "Content-Type": "application/json" } });
}

// GET /_api/tutor/guides: the teaching guides, for verified tutors (and admins) only
export const tutorGuidesGet = (r: Request, ctx: Ctx) =>
  runEndpoint(r, ctx, { rule: "any" }, async (actor) => {
    if (actor.role !== "admin" && !(await isApprovedTutor(ctx, actor.id))) {
      throw new HttpError(403, "The tutor guides are for verified Klassroot tutors. Finish your onboarding (free course, exam and appointment letter) to unlock them.");
    }
    return { guides: TUTOR_GUIDES };
  });
