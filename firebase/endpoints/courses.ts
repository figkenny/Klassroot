import superjson from "superjson";
import { schema as editSchema } from "../../endpoints/course/edit_GET.schema";
import { schema as createSchema } from "../../endpoints/course/create_POST.schema";
import { schema as examStartSchema } from "../../endpoints/course/exam_start_POST.schema";
import { schema as examSubmitSchema } from "../../endpoints/course/exam_submit_POST.schema";
import { schema as extrasGetSchema } from "../../endpoints/course/extras_GET.schema";
import { schema as extrasPostSchema } from "../../endpoints/course/extras_POST.schema";
import { schema as getSchema } from "../../endpoints/course/get_GET.schema";
import { schema as lessonCompleteSchema } from "../../endpoints/course/lesson_complete_POST.schema";
import { schema as removeSchema } from "../../endpoints/course/remove_POST.schema";
import { schema as reviewDeleteSchema } from "../../endpoints/course/review_delete_POST.schema";
import { schema as reviewSchema } from "../../endpoints/course/review_POST.schema";
import { schema as reviewsSchema } from "../../endpoints/course/reviews_GET.schema";
import { schema as updateSchema } from "../../endpoints/course/update_POST.schema";
import { schema as videoUploadSchema } from "../../endpoints/course/video_upload_POST.schema";
import { createCourse, courseForEdit, courseReviews, deleteCourseReview, examStart, examSubmit, getCourse, getCourseExtras, lessonComplete, listCourses, myCourses, removeCourse, saveCourseExtras, saveCourseReview, updateCourse, verifyCertificate, videoUploadSlot } from "../courses";
import type { Ctx } from "../context";
import { runEndpoint } from "../runEndpoint";

export const courseList = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (a) => listCourses(ctx, a));
export const courseMine = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (a) => myCourses(ctx, a));
export const courseGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: getSchema }, (a, i) => getCourse(ctx, a, i.id));
export const courseEdit = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: editSchema }, (a, i) => courseForEdit(ctx, a, i.id));
export const courseCreate = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: createSchema }, (a, i) => createCourse(ctx, a, i));
export const courseUpdate = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: updateSchema }, (a, i) => updateCourse(ctx, a, i));
export const courseRemove = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: removeSchema }, (a, i) => removeCourse(ctx, a, i.courseId));
export const courseLessonComplete = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: lessonCompleteSchema }, (a, i) => lessonComplete(ctx, a, i));
export const courseExamStart = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: examStartSchema }, (a, i) => examStart(ctx, a, i.courseId));
export const courseExamSubmit = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: examSubmitSchema }, (a, i) => examSubmit(ctx, a, i));
export const courseExtrasGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: extrasGetSchema }, (a, i) => getCourseExtras(ctx, a, i.courseId));
export const courseExtrasPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: extrasPostSchema }, (a, i) => saveCourseExtras(ctx, a, i));
export const courseReview = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: reviewSchema }, (a, i) => saveCourseReview(ctx, a, i));
export const courseReviewDelete = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: reviewDeleteSchema }, (a, i) => deleteCourseReview(ctx, a, i.courseId));
export const courseReviewsGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: reviewsSchema }, (a, i) => courseReviews(ctx, a, i.courseId));
export const courseVideoUpload = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: videoUploadSchema }, (a, i) => videoUploadSlot(ctx, a, i));
// PUBLIC: anyone (an employer, a school) can check a certificate code.
export async function courseVerify(request: Request, ctx: Ctx): Promise<Response> {
  const code = new URL(request.url).searchParams.get("code") ?? "";
  return new Response(superjson.stringify(await verifyCertificate(ctx, code)), { headers: { "Content-Type": "application/json" } });
}
