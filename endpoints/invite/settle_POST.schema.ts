import { apiCall } from "../../helpers/apiCall";

export type OutputType = { paid: number };
export const postInviteSettle = () => apiCall<OutputType>("POST", "invite/settle", {});