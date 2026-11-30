import { z } from "zod";
import { apiCall } from "../helpers/apiCall";

export const schema = z.object({
  setupKey: z.string().min(1, "Enter your setup key").max(200),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postSetup = (body: InputType) =>
  apiCall<OutputType>("POST", "setup", schema.parse(body));