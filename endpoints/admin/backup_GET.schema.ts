import { apiCall } from "../../helpers/apiCall";

// Every table's rows as plain JSON. Passwords, login sessions, login attempts and reset codes are never included.
export type OutputType = {
  exportedAt: string;
  tables: Record<string, unknown[]>;
  truncated?: string[]; // tables too big for this download (use Firestore's own export for those)
};

export const getAdminBackup = () => apiCall<OutputType>("GET", "admin/backup");
