import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// grant = make the member a fully active tutor now; remove = take tutor status away again
export const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter the member's email address"),
  action: z.enum(["grant", "remove"]),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true; name: string };

export const postTutorGrant = (body: InputType) => apiCall<OutputType>("POST", "admin/tutor_grant", schema.parse(body));
