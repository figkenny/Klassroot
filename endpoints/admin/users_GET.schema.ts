import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  q: z.string().trim().max(100).default(""),
  filter: z.enum(["all", "worker", "employer", "admin", "tutor", "agent"]).default("all"),
  page: z.coerce.number().int().min(1).default(1),
});
export type InputType = z.input<typeof schema>;

export type UserRow = {
  id: number;
  name: string;
  email: string;
  role: string;
  accountType: string;
  avatarUrl: string | null;
  joinedAt: string | null;
  balanceKobo: number;
  isTutor: boolean;
  isAgent: boolean;
  state: "active" | "suspended" | "removed";
  suspendedUntil: string | null;
};
export type OutputType = {
  items: UserRow[];
  total: number; // matching the search and filter
  page: number;
  pageSize: number;
  counts: { all: number; worker: number; employer: number; admin: number; tutor: number; agent: number };
};

export const getAdminUsers = (p: InputType) => {
  const q = new URLSearchParams({ q: p.q ?? "", filter: p.filter ?? "all", page: String(p.page ?? 1) });
  return apiCall<OutputType>("GET", `admin/users?${q.toString()}`);
};