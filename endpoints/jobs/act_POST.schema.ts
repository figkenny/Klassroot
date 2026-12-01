import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

const id = z.number().int().positive();

// Every step of a job after it is posted goes through here, so the money rules live in one place.
export const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept"), jobId: id, bidId: id }),
  z.object({ action: z.literal("cancel"), jobId: id }),
  z.object({
    action: z.literal("submit"),
    jobId: id,
    fileKey: z.string().min(10).max(200),
    fileName: z.string().trim().min(1).max(150),
    note: z.string().trim().max(600).optional(),
  }),
  z.object({ action: z.literal("approve"), jobId: id }),
  z.object({ action: z.literal("revision"), jobId: id, note: z.string().trim().min(5, "Say what needs to change").max(600) }),
  z.object({ action: z.literal("dispute"), jobId: id, reason: z.string().trim().min(10, "Explain the problem (at least 10 characters)").max(800) }),
  z.object({ action: z.literal("refund"), jobId: id }),
]);

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

export const postJobAct = (body: InputType) => apiCall<OutputType>("POST", "jobs/act", schema.parse(body));
