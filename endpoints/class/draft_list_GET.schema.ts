import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { DraftKind } from "../../helpers/draftRules";

export const schema = z.object({ classId: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type DraftItem = { id: number; title: string; kind: DraftKind; content: string; status: "draft"; createdAt: string; updatedAt: string };
export type OutputType = { drafts: DraftItem[] };

export const getClassDrafts = (classId: number) => apiCall<OutputType>("GET", `class/draft_list?classId=${classId}`);
