import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { allSupportCategoryKeys } from "../../helpers/supportCategories";

export const schema = z.object({
  kind: z.enum(["support", "dispute"]),
  category: z.enum(allSupportCategoryKeys),
  subject: z.string().trim().min(3, "Add a short subject").max(100),
  message: z.string().trim().min(10, "Please explain what happened (at least 10 characters)").max(1500),
  submissionId: z.number().int().positive().optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { id: number };

export const postSupportCreate = (body: InputType) =>
  apiCall<OutputType>("POST", "support/create", schema.parse(body));