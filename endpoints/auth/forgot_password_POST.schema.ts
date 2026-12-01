import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({ email: z.string().trim().email("Enter the email you registered with") });
export type OutputType = { ok: true; message: string };

export const postForgotPassword = async (body: z.infer<typeof schema>): Promise<OutputType> => {
  const res = await fetch(`/_api/auth/forgot_password`, {
    method: "POST",
    body: superjson.stringify(schema.parse(body)),
    headers: { "Content-Type": "application/json" },
    credentials: "include",
  });
  const text = await res.text();
  if (!res.ok) throw new Error(superjson.parse<{ message: string }>(text).message || "Something went wrong. Please try again.");
  return superjson.parse<OutputType>(text);
};