import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ draftId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
// the id of the lesson / classwork / test / homework that was posted to the classroom
export type OutputType = { postId: number };

export const publishClassDraft = (draftId: number) => apiCall<OutputType>("POST", "class/draft_publish", schema.parse({ draftId }));
