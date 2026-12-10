import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { DRAFT_KINDS, MAX_DRAFT_CHARS, MAX_DRAFT_TITLE } from "../../helpers/draftRules";
import type { DraftItem } from "./draft_list_GET.schema";

// Creates a draft (no draftId) or saves changes to one (draftId). The screen calls this again every few seconds while the tutor types.
export const schema = z.object({
  classId: z.number().int().positive(),
  draftId: z.number().int().positive().optional(),
  title: z.string().trim().max(MAX_DRAFT_TITLE, "The title is too long"),
  kind: z.enum(DRAFT_KINDS),
  content: z.string().max(MAX_DRAFT_CHARS, "That draft is too long"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = DraftItem;

export const saveClassDraft = (body: InputType) => apiCall<OutputType>("POST", "class/draft_save", schema.parse(body));
