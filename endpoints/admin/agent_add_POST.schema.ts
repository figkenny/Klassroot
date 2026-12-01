import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ email: z.string().trim().toLowerCase().email("Enter the member's email address") });

export type InputType = z.infer<typeof schema>;
export type OutputType = { name: string };

export const postAgentAdd = (body: InputType) => apiCall<OutputType>("POST", "admin/agent_add", schema.parse(body));