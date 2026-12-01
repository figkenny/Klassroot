import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ courseId: z.number().int().positive() });

export type InputType = z.infer<typeof schema>;
export type OutputType = { code: string };

export const postCertificatePay = (body: InputType) => apiCall<OutputType>("POST", "course/certificate_pay", schema.parse(body));
