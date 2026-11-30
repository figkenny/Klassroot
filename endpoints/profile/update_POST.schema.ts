import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

const text = (max: number) => z.string().trim().max(max);

export const schema = z.object({
  displayName: z.string().trim().min(2, "Enter your full name").max(60),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, "Username: 3 to 20 letters, numbers or underscores")
    .or(z.literal("")),
  phone: z
    .string()
    .trim()
    .regex(/^(\+234|0)\d{10}$/, "Enter a Nigerian phone number like 08012345678")
    .or(z.literal("")),
  state: text(40),
  location: text(80),
  bio: text(300),
  occupation: text(80),
  experience: text(300),
  skills: text(200),
  languages: text(100),
  showLocation: z.boolean(),
  showSkills: z.boolean(),
  showPhone: z.boolean(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postProfileUpdate = (body: InputType) =>
  apiCall<OutputType>("POST", "profile/update", schema.parse(body));