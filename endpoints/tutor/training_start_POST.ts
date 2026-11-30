import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { getTrainingCourseId } from "../../helpers/tutorOnboarding";
import { schema, type OutputType } from "./training_start_POST.schema";

// Enrols an approved tutor in the free "Introduction to Desktop Publishing" course (nothing is charged).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "worker", schema }, async (actor) => {
    const app = await db.selectFrom("tutorApplications").select(["status", "grandfathered"]).where("userId", "=", actor.id).executeTakeFirst();
    if (!app || app.status !== "approved") throw new HttpError(403, "Your tutor application hasn't been approved yet.");
    const courseId = await getTrainingCourseId();
    if (!courseId) throw new HttpError(503, "The training course isn't available right now. Please contact support.");
    const course = await db.selectFrom("courses").select(["id", "status", "priceKobo"]).where("id", "=", courseId).executeTakeFirst();
    if (!course || course.status !== "published" || course.priceKobo !== 0) {
      throw new HttpError(503, "The training course isn't available right now. Please contact support.");
    }
    await db
      .insertInto("courseEnrollments")
      .values({ courseId, studentId: actor.id, priceKobo: 0, creatorKobo: 0, feeKobo: 0 })
      .onConflict((oc) => oc.doNothing())
      .execute();
    return { courseId } satisfies OutputType;
  });
}
