import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(200) });

export type InputType = z.infer<typeof schema>;
export type OutputType = { deleted: number };

export const postAdminPqQuestionsDelete = (body: InputType) => apiCall<OutputType>("POST", "admin/pq_questions_delete", schema.parse(body));
