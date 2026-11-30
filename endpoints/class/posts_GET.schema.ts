import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ classId: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;

export type BoardAuthor = { id: number; name: string; avatarUrl: string | null; isTutor: boolean; isKlassroot?: boolean };
export type BoardComment = { id: number; body: string; createdAt: string; author: BoardAuthor; canDelete: boolean };
export type BoardPost = {
  id: number;
  body: string;
  createdAt: string;
  author: BoardAuthor;
  canDelete: boolean;
  comments: BoardComment[];
};
export type OutputType = {
  classTitle: string;
  tutorName: string;
  startsAt: string;
  durationMinutes: number;
  joinLink: string | null;
  canPost: boolean;
  canComment: boolean;
  posts: BoardPost[];
  // students who have joined (not counting the tutor)
  enrolledCount?: number;
  // the class is run by Klassroot itself (shown as "by Klassroot" with the purple badge)
  byKlassroot?: boolean;
};

export const getClassBoard = (classId: number) => apiCall<OutputType>("GET", `class/posts?classId=${classId}`);