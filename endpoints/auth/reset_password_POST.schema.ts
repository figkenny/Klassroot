import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({
  token: z.string().regex(/^[0-9a-f]{64}$/, "This reset link isn't valid. Request a new one."),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});
export type OutputType = { ok: true };

export const postResetPassword = async (body: z.infer<typeof schema>): Promise<OutputType> => {
  const res = await fetch(`/_api/auth/reset_password`, {
    method: "POST",
    body: superjson.stringify(schema.parse(body)),
    headers: { "Content-Type": "application/json" },
    credentials: "include",
  });
  const text = await res.text();
  if (!res.ok) throw new Error(superjson.parse<{ message: string }>(text).message || "Could not change the password. Please try again.");
  return superjson.parse<OutputType>(text);
};