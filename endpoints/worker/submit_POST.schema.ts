import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z
  .object({
    taskId: z.number().int().positive(),
    proofText: z.string().trim().max(1000).default(""),
    proofUrl: z.union([z.literal(""), z.string().trim().url("Proof link must be a valid URL")]).optional(),
    // set after a screenshot was uploaded with worker/proof_upload
    proofImageKey: z.string().regex(/^proofs\/\d+\/[0-9a-f-]+\.jpg$/).optional(),
  })
  .refine((v) => v.proofText.length >= 3 || !!v.proofImageKey, {
    message: "Describe what you did, or add a screenshot",
    path: ["proofText"],
  });

export type InputType = z.input<typeof schema>;
export type OutputType = { ok: true };

export const postWorkerSubmit = (body: InputType) =>
  apiCall<OutputType>("POST", "worker/submit", schema.parse(body));