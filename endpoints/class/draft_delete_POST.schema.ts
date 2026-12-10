import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ draftId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const deleteClassDraft = (draftId: number) => apiCall<OutputType>("POST", "class/draft_delete", schema.parse({ draftId }));
