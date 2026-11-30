import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";
import type { AccountType, UserRole } from "../../helpers/schema";
import type { UserStats } from "../../helpers/getUserStats";

export const schema = z.object({
  userId: z.coerce.number().int().positive(),
});

export type InputType = z.infer<typeof schema>;

export type PublicReview = { rating: number; comment: string; reviewerName: string; createdAt: string };

export type OutputType = {
  id: number;
  displayName: string;
  username: string | null;
  role: UserRole;
  accountType: AccountType;
  avatarUrl: string | null;
  joinedAt: string | null;
  bio: string | null;
  occupation: string | null;
  experience: string | null;
  languages: string | null;
  state: string | null;
  location: string | null;
  skills: string | null;
  phone: string | null;
  stats: Pick<UserStats, "certificates" | "coursesEnrolled" | "classesJoined" | "rating" | "reviewCount">;
  reviews: PublicReview[];
  // Klassroot credibility badge earned through activity on days with no paid sale (Bronze, Silver or Gold)
  credibilityLevel?: string | null;
};

export const getPublicProfile = (userId: number) => apiCall<OutputType>("GET", `profile/public?userId=${userId}`);