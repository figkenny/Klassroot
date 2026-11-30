import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({
  competitionId: z.coerce.number().int().positive(),
  view: z.enum(["rankings", "matches", "draws"]).default("rankings"),
  roundId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export type InputType = z.input<typeof schema>;

export type RankingRow = {
  rank: number;
  name: string;
  score: number;
  timeMs: number | null;
  played: boolean;
  tieNote: string | null;
  qualification: "direct" | "bye" | "preliminary";
  seed: number;
  stillIn: boolean;
  finalPosition: number | null;
};
export type MatchRow = {
  id: number;
  matchNo: number;
  isBye: boolean;
  status: string;
  a: { name: string | null; source: string; score: number | null; timeMs: number | null };
  b: { name: string | null; source: string; score: number | null; timeMs: number | null };
  winner: string | null;
  decidedBy: string | null;
};
export type DrawRow = { id: number; context: string; subject: string; names: string[]; result: string[]; at: string };

export type OutputType = {
  competition: {
    id: number;
    title: string;
    stage: string;
    roundOpen: boolean;
    format: string;
    seeded: boolean;
    secondsPerRound: number;
    enrolmentClosed: boolean;
    confirmedCount: number; // live count before enrolment closes, the frozen count afterwards
    qualifyingPlayed: number;
  };
  bracket: null | {
    participantCount: number;
    openingSize: number;
    openingRoundKey: string;
    preliminaryMatches: number;
    byes: number;
    directQualifiers: number;
    seeded: boolean;
    status: string;
    generatedAt: string;
  };
  rounds: { id: number; key: string; label: string; position: number; entrants: number; status: string; poolStage: string; matches: number; decided: number; byes: number }[];
  advancing: number; // participants still in the competition
  view: "rankings" | "matches" | "draws";
  page: number;
  pageSize: number;
  total: number;
  rankings: RankingRow[];
  matches: MatchRow[];
  draws: DrawRow[];
};

export const getAdminQuizBracket = (p: InputType) => {
  const q = new URLSearchParams({ competitionId: String(p.competitionId), view: p.view ?? "rankings", page: String(p.page ?? 1) });
  if (p.roundId) q.set("roundId", String(p.roundId));
  return apiCall<OutputType>("GET", `admin/quiz_bracket?${q.toString()}`);
};