import { apiCall } from "../../helpers/apiCall";
import type { AccountType, UserRole } from "../../helpers/schema";
import type { UserStats } from "../../helpers/getUserStats";

export type MyProfile = {
  id: number;
  displayName: string;
  email: string;
  role: UserRole;
  accountType: AccountType;
  avatarUrl: string | null;
  joinedAt: string | null;
  username: string;
  phone: string;
  state: string;
  location: string;
  bio: string;
  occupation: string;
  experience: string;
  skills: string;
  languages: string;
  showLocation: boolean;
  showSkills: boolean;
  showPhone: boolean;
  stats: UserStats;
};

export type OutputType = MyProfile;

export const getMyProfile = () => apiCall<OutputType>("GET", "profile/me");