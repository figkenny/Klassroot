import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ jobId: z.coerce.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { url: string; fileName: string };

export const getJobDownload = (jobId: number) => apiCall<OutputType>("GET", `jobs/download?jobId=${jobId}`);
