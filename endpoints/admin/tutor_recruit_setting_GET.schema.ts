import { apiCall } from "../../helpers/apiCall";

export type OutputType = { percent: number };
export const getTutorRecruitSetting = () => apiCall<OutputType>("GET", "admin/tutor_recruit_setting");
