import { apiCall } from "../../helpers/apiCall";
import type { getMyProfile } from "../../helpers/tutorProfile";

export type OutputType = Awaited<ReturnType<typeof getMyProfile>> & { sampleFileUrl: string | null };
export const getMyTutorProfile = () => apiCall<OutputType>("GET", "tutor/my_profile");