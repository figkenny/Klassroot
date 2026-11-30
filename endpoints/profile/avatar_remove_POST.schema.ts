import { apiCall } from "../../helpers/apiCall";

export type OutputType = { ok: true };

export const postAvatarRemove = () => apiCall<OutputType>("POST", "profile/avatar_remove", {});