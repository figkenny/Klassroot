import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { LESSON_KINDS, MAX_QUESTIONS, MAX_TIME_LIMIT_MINUTES } from "../../helpers/classroomLessons";
import { MAX_LESSON_CHARS } from "../../helpers/lessonFormat";
import { MAX_POST_ATTACHMENTS } from "../../helpers/classroomRules";

export const assessmentQuestionSchema = z
  .object({
    question: z.string().trim().min(3, "Write each question out").max(500, "A question is too long"),
    options: z.array(z.string().trim().min(1, "Fill in every answer option").max(200, "An answer option is too long")).min(2, "Give at least 2 options").max(5),
    correctIndex: z.number().int().min(0).max(4),
    marks: z.number().int().min(1).max(10).optional(),
    // the tutor's own marking note: shown to the tutor only
    note: z.string().trim().max(500).optional(),
    // why the correct answer is right: shown to students after they hand in
    explanation: z.string().trim().max(600).optional(),
  })
  .refine((q) => q.correctIndex < q.options.length, { message: "Choose the correct answer for every question" });

export type AssessmentQuestionInput = z.infer<typeof assessmentQuestionSchema>;

// kind / title / subject / topic / assessment are optional, so older app versions that only send `body` keep working.
export const schema = z.object({
  classId: z.number().int().positive(),
  body: z.string().trim().min(1, "Write something to post").max(MAX_LESSON_CHARS, "That post is too long"),
  kind: z.enum(LESSON_KINDS).optional(),
  title: z.string().trim().max(120, "The title is too long").optional(),
  subject: z.string().trim().max(60, "The subject is too long").optional(),
  topic: z.string().trim().max(80, "The topic is too long").optional(),
  // private videos / PDFs uploaded with class/attachment_upload (optional, so older app versions keep working)
  attachments: z
    .array(
      z.object({
        fileKey: z.string().min(10).max(200),
        fileName: z.string().trim().min(1).max(150),
        sizeBytes: z.number().int().positive(),
      })
    )
    .max(MAX_POST_ATTACHMENTS, "You can attach up to 4 files to one post")
    .optional(),
  // a drawn diagram (from the Tutor Assistant's Teach & draw). Checked again on the server before it is saved.
  diagram: z.unknown().optional(),
  // makes a classwork, test or homework a computer-based exam that is marked automatically
  assessment: z
    .object({
      timeLimitMinutes: z.number().int().min(1).max(MAX_TIME_LIMIT_MINUTES).nullable().optional(),
      questions: z.array(assessmentQuestionSchema).min(1, "Add at least one question").max(MAX_QUESTIONS),
    })
    .optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { id: number };

export const postClassPost = (body: InputType) => apiCall<OutputType>("POST", "class/post_create", schema.parse(body));
