import { z } from "zod";
import superjson from "superjson";
import { User } from "../helpers/User";

export const schema = z.object({
  token: z.string().min(10).max(100),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { user: User };

export const postClaim = async (body: InputType): Promise<OutputType> => {
  const res = await fetch(`/_api/claim`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: superjson.stringify(schema.parse(body)),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(superjson.parse<{ error: string }>(text).error);
  return superjson.parse<OutputType>(text);
};