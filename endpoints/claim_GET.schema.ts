import { apiCall } from "../helpers/apiCall";

export type OutputType = { displayName: string; email: string };

export const getClaim = (token: string) =>
  apiCall<OutputType>("GET", `claim?token=${encodeURIComponent(token)}`);