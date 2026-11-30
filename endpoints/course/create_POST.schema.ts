import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_CLASS_PRICE_KOBO, MIN_CLASS_PRICE_KOBO } from "../../helpers/classroomRules";
import { COURSE_CATEGORIES } from "../../helpers/courseRules";

const price = z
  .number()
  .int()
  .min(0)
  .max(MAX_CLASS_PRICE_KOBO)
  .refine((n) => n === 0 || n >= MIN_CLASS_PRICE_KOBO, "A price must be free or at least ₦500");

export const lessonSchema = z.object({
  // present when editing an existing lesson (keeps students' progress on it)
  id: z.number().int().positive().optional(),
  title: z.string().trim().min(3, "Each lesson needs a title").max(120),
  content: z.string().trim().min(20, "Each lesson needs some content (at least 20 characters)").max(8000),
  videoUrl: z
    .union([z.literal(""), z.string().trim().url("Video link must be a web address").startsWith("https://", "Video link must start with https://")])
    .default(""),
  // set after a video was uploaded with course/video_upload
  videoKey: z
    .string()
    .regex(/^course-video\/\d+\/[0-9a-f-]+\.(mp4|webm|mov)$/)
    .nullish(),
});

export const questionSchema = z
  .object({
    id: z.number().int().positive().optional(),
    question: z.string().trim().min(5, "Each question needs some text").max(400),
    options: z.array(z.string().trim().min(1, "Options can't be empty").max(200)).min(2).max(5),
    correctIndex: z.number().int().min(0),
  })
  .refine((q) => q.correctIndex < q.options.length, { message: "Mark one option as correct", path: ["correctIndex"] });

export const courseBody = z.object({
  title: z.string().trim().min(5, "Give the course a clear title").max(100),
  description: z.string().trim().min(30, "Describe the course (at least 30 characters)").max(2000),
  category: z.enum(COURSE_CATEGORIES),
  priceKobo: price,
  examFeeKobo: price,
  certificateFeeKobo: price,
  passMarkPercent: z.number().int().min(50).max(100),
  maxAttempts: z.number().int().min(1).max(10),
  examMinutes: z.number().int().min(5).max(240),
  lessons: z.array(lessonSchema).min(1, "Add at least one lesson").max(40),
  questions: z.array(questionSchema).min(3, "Add at least 3 exam questions").max(60),
});

export const schema = courseBody;

export type InputType = z.input<typeof schema>;
export type OutputType = { id: number; status: "pending" | "published" };

export const postCourseCreate = (body: InputType) => apiCall<OutputType>("POST", "course/create", schema.parse(body));
