import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { SocialPlatformArrayValues, TaskActionArrayValues } from "../../helpers/schema";

export const schema = z
  .object({
    platform: z.enum(SocialPlatformArrayValues),
    action: z.enum(TaskActionArrayValues),
    title: z.string().trim().min(3, "Title is required").max(120),
    instructions: z.string().trim().min(3, "Instructions are required").max(1000),
    targetUrl: z.string().trim().url("Target link must be a valid URL"),
    customCommentText: z.string().trim().max(500).optional(),
    priceKobo: z.number().int().min(500, "Minimum price is ₦5").max(1_000_000),
    slotsTotal: z.number().int().min(1).max(1000),
  })
  .refine((v) => v.action !== "custom_comment" || !!v.customCommentText, {
    message: "Enter the comment workers should post",
    path: ["customCommentText"],
  });

export type InputType = z.infer<typeof schema>;
export type OutputType = { id: number };

export const postEmployerTask = (body: InputType) =>
  apiCall<OutputType>("POST", "employer/tasks", schema.parse(body));