import { apiCall } from "../../helpers/apiCall";

export type OutputType = { percent: number };
export const getInviteSetting = () => apiCall<OutputType>("GET", "admin/invite_setting");