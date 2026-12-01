import { apiCall } from "../../helpers/apiCall";

export type KpEntry = { id: number; kind: string; amount: number; note: string | null; day: string | null; createdAt: string };
export type KpLock = { id: number; amount: number; periodDays: number; unlockAt: string };

export type OutputType = {
  ngnPerUsd: number;
  balance: number;
  locked: number;
  available: number;
  season: { number: number; dayOfSeason: number; daysLeft: number; length: number; dailyPool: number; nextDailyPool: number };
  today: { myScore: number; totalScore: number; estimatedKp: number; hasSale: boolean };
  credibility: { score: number; level: string | null; next: { name: string; needed: number } | null };
  supply: { issued: number; cap: number };
  locks: KpLock[];
  recent: KpEntry[];
};

export const getKpSummary = () => apiCall<OutputType>("GET", "kp/summary");
