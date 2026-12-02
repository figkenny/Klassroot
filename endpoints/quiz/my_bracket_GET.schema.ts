import { z } from "zod";
import { apiCall } from "../../helpers/apiCall";

export const schema = z.object({ competitionId: z.coerce.number().int().positive() });

export type MatchLine = {
  roundLabel: string;
  roundStatus: string;
  opponent: string; // a name, "Bye", or where the opponent comes from while it is not known yet
  state: "to_play" | "played" | "waiting" | "bye" | "won" | "lost";
  yourScore: number | null;
  theirScore: number | null; // only once the match is closed
  decidedBy: string | null;
  isPreliminary: boolean;
};

export type OutputType = {
  bracketReady: boolean;
  mine: null | {
    rank: number;
    of: number;
    score: number;
    timeMs: number | null;
    played: boolean;
    tieNote: string | null;
    qualification: "direct" | "bye" | "preliminary";
    seed: number | null;
    openingRound: string;
  };
  matches: MatchLine[];
  status: "qualifying" | "waiting_bracket" | "in_bracket" | "eliminated" | "champion" | "not_entered";
};

export const getMyBracket = (competitionId: number) => apiCall<OutputType>("GET", `quiz/my_bracket?competitionId=${competitionId}`);