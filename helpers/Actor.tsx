import type { AccountType, UserRole } from "./schema";

export type Actor = {
  id: number;
  email: string;
  displayName: string;
  role: UserRole;
  accountType: AccountType;
};