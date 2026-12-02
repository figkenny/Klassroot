import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import { REMINDER_STAGES } from "../../helpers/tutorReminders";

// Send a reminder, as Klassroot, to every tutor at one onboarding step (or, with test, only to yourself).
export const schema = z.object({
  stage: z.enum(REMINDER_STAGES),
  title: z.string().trim().min(5, "Write a title").max(120, "Keep the title under 120 characters"),
  body: z.string().trim().min(20, "Write a message").max(2000, "Keep the message under 2,000 characters"),
  email: z.boolean(),
  test: z.boolean(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { sent: number; emailed: number; emailFailed: number; remaining: number; test: boolean };

export const postTutorRemind = (body: InputType) => apiCall<OutputType>("POST", "admin/tutor_remind", schema.parse(body));
