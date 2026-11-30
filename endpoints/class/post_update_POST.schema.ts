import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { MAX_QUESTIONS, MAX_TIME_LIMIT_MINUTES } from "../../helpers/classroomLessons";
import { MAX_LESSON_CHARS } from "../../helpers/lessonFormat";
import { MAX_POST_ATTACHMENTS } from "../../helpers/classroomRules";
import { assessmentQuestionSchema } from "./post_create_POST.schema";

// A tutor changes a post they already made. Anything left out stays as it was.
export const schema = z.object({
  postId: z.number().int().positive(),
  title: z.string().trim().min(1, "Give the post a title").max(120, "The title is too long").optional(),
  topic: z.string().trim().max(80, "The topic is too long").optional(),
  body: z.string().trim().min(1, "Write something to post").max(MAX_LESSON_CHARS, "That post is too long").optional(),
  // files already on the post that should stay (the others are removed); leave out to change nothing
  keepAttachmentIds: z.array(z.number().int().positive()).max(MAX_POST_ATTACHMENTS).optional(),
  // newly uploaded files (class/attachment_upload) to add
  newAttachments: z
    .array(z.object({ fileKey: z.string().min(10).max(200), fileName: z.string().trim().min(1).max(150), sizeBytes: z.number().int().positive() }))
    .max(MAX_POST_ATTACHMENTS)
    .optional(),
  // replaces the exam's questions and time limit (not possible once a student has started it)
  assessment: z
    .object({
      timeLimitMinutes: z.number().int().min(1).max(MAX_TIME_LIMIT_MINUTES).nullable().optional(),
      questions: z.array(assessmentQuestionSchema).min(1, "Add at least one question").max(MAX_QUESTIONS),
    })
    .optional(),
  // turns a computer-based exam back into a normal post (not possible once a student has started it)
  removeAssessment: z.boolean().optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postClassPostUpdate = (body: InputType) => apiCall<OutputType>("POST", "class/post_update", schema.parse(body));
