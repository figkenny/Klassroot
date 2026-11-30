import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { getPublicProfile } from "../../helpers/tutorProfile";

export const schema = z.object({ id: z.coerce.number().int().positive() });
export type InputType = z.infer<typeof schema>;
export type OutputType = Awaited<ReturnType<typeof getPublicProfile>>;
export const getTutorProfile = (id: number) => apiCall<OutputType>("GET", `tutor/profile?id=${id}`);