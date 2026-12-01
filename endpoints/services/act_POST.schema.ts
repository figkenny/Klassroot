import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

const id = z.number().int().positive();

export const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("hire"), serviceId: id }),
  z.object({ action: z.literal("pause"), serviceId: id }),
  z.object({ action: z.literal("resume"), serviceId: id }),
]);

export type InputType = z.infer<typeof schema>;
// jobId is returned for "hire" so the buyer can open the order straight away
export type OutputType = { ok: true; jobId?: number };

export const postServiceAct = (body: InputType) => apiCall<OutputType>("POST", "services/act", schema.parse(body));
