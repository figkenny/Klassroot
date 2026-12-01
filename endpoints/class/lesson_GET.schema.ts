import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { BoardAuthor, BoardComment } from "./posts_GET.schema";
import type { Diagram } from "../../helpers/aiParse";
import type { AssessmentSummary } from "./lessons_GET.schema";

export const schema = z.object({ postId: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;

export type LessonAttachment = { id: number; kind: "video" | "pdf"; fileName: string; sizeBytes: number };

export type OutputType = {
  // files are listed here but never linked: the viewer asks class/attachment_access for a short-lived view
  attachments?: LessonAttachment[];
  // a diagram drawn by the Tutor Assistant, posted with the lesson (older apps ignore it)
  diagram?: Diagram | null;
  id: number;
  classId: number;
  kind: string;
  title: string;
  subject: string;
  topic: string;
  body: string;
  createdAt: string;
  author: BoardAuthor;
  canDelete: boolean;
  canComment: boolean;
  isTutor: boolean;
  assessment: AssessmentSummary | null;
  comments: BoardComment[];
};

export const getClassLesson = (postId: number) => apiCall<OutputType>("GET", `class/lesson?postId=${postId}`);
