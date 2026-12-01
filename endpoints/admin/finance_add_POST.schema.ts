import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

// role "head" makes them the Head of Finance (a previous head becomes an ordinary member). Adding someone who is
// already on the team changes their role.
export const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter the member's registered email address"),
  role: z.enum(["head", "member"]),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { name: string; role: "head" | "member" };

export const postFinanceAdd = (body: InputType) => apiCall<OutputType>("POST", "admin/finance_add", schema.parse(body));
