import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ userId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { reassigned: number };

export const postAgentRemove = (body: InputType) => apiCall<OutputType>("POST", "admin/agent_remove", schema.parse(body));