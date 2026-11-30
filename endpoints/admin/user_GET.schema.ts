import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ id: z.coerce.number().int().positive() });
export type InputType = z.infer<typeof schema>;

export type OutputType = {
  id: number;
  name: string;
  email: string;
  role: string;
  accountType: string;
  avatarUrl: string | null;
  joinedAt: string | null;
  lastSeenAt: string | null;
  profile: { username: string | null; state: string | null; location: string | null; phone: string | null; occupation: string | null; bio: string | null };
  money: { balanceKobo: number; withdrawableKobo: number; depositedKobo: number; earnedKobo: number; withdrawnKobo: number; pendingWithdrawalKobo: number };
  activity: { classesJoined: number; classesTaught: number; coursesEnrolled: number; coursesCreated: number; certificates: number; quizEntries: number; complaints: number; referrals: number };
  flags: { isTutor: boolean; tutorStatus: string | null; isAgent: boolean };
  // added with suspensions: older app versions ignore it
  status: { state: "active" | "suspended" | "removed"; suspendedUntil: string | null; suspensionReason: string | null; removedAt: string | null; removalReason: string | null };
  recent: { id: number; kind: string; amountKobo: number; note: string | null; createdAt: string }[];
};

export const getAdminUser = (id: number) => apiCall<OutputType>("GET", `admin/user?id=${id}`);