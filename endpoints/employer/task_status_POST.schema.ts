import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  taskId: z.number().int().positive(),
  status: z.enum(["open", "paused", "closed"]),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { refundedKobo: number };

export const postEmployerTaskStatus = (body: InputType) =>
  apiCall<OutputType>("POST", "employer/task_status", schema.parse(body));