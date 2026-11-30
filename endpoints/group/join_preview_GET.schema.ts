import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ code: z.string().trim().min(6).max(40) });
export type InputType = z.infer<typeof schema>;
// Shown to anyone who opens a group link, even before they sign in
export type OutputType = { name: string; memberCount: number; full: boolean };

export const getGroupJoinPreview = (code: string) => apiCall<OutputType>("GET", `group/join_preview?code=${encodeURIComponent(code)}`);
