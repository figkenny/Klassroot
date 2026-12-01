import { apiCall } from "../../helpers/apiCall";
import type { myInviteEarnings } from "../../helpers/inviteCommission";

export type OutputType = Awaited<ReturnType<typeof myInviteEarnings>>;
export const getMyInviteEarnings = () => apiCall<OutputType>("GET", "invite/mine");