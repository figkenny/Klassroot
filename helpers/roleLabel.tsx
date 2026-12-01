import type { AccountType, UserRole } from "./schema";

export const roleLabel = (role: UserRole, accountType: AccountType) =>
  role === "admin" ? "Admin" : "Member";