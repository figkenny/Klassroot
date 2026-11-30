import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type MatchLine, type OutputType } from "./my_bracket_GET.schema";

// What a participant sees about their own place in a knockout competition: score, rank, how they qualified, and every
// match they have been drawn in. Opponents' scores stay hidden until a match is closed.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const entry = await db.selectFrom("quizEntries").select(["id", "active", "finalPosition"]).where("competitionId", "=", input.competitionId).where("userId", "=", actor.id).executeTakeFirst();
    if (!entry) return { bracketReady: false, mine: null, matches: [], status: "not_entered" } satisfies OutputType;

    const bracket = await db.selectFrom("quizBrackets").selectAll().where("competitionId", "=", input.competitionId).executeTakeFirst();
    const ranking = await db.selectFrom("quizRankings").selectAll().where("competitionId", "=", input.competitionId).where("entryId", "=", entry.id).executeTakeFirst();
    if (!bracket || !ranking) {
      const comp = await db.selectFrom("quizCompetitions").select(["stage"]).where("id", "=", input.competitionId).executeTakeFirstOrThrow();
      return { bracketReady: false, mine: null, matches: [], status: comp.stage === "state_round" ? "qualifying" : "waiting_bracket" } satisfies OutputType;
    }

    const rounds = await db.selectFrom("quizRounds").select(["id", "key", "label", "status", "position"]).where("competitionId", "=", input.competitionId).orderBy("position").execute();
    const roundById = new Map(rounds.map((r) => [r.id, r]));
    const mine = await db
      .selectFrom("quizMatches")
      .selectAll()
      .where("competitionId", "=", input.competitionId)
      .where((eb) => eb.or([eb("aEntryId", "=", entry.id), eb("bEntryId", "=", entry.id)]))
      .execute();
    const oppIds = mine.map((m) => (m.aEntryId === entry.id ? m.bEntryId : m.aEntryId)).filter((x): x is number => x !== null);
    const opp = oppIds.length
      ? await db.selectFrom("quizEntries").innerJoin("users", "users.id", "quizEntries.userId").select(["quizEntries.id", "users.displayName"]).where("quizEntries.id", "in", oppIds).execute()
      : [];
    const nameOf = new Map(opp.map((o) => [o.id, o.displayName]));

    // also show the match this player WILL be in next (not yet filled with an opponent)
    const lines: MatchLine[] = mine
      .map((m): MatchLine | null => {
        const r = roundById.get(m.roundId);
        if (!r) return null;
        const isA = m.aEntryId === entry.id;
        const oppId = isA ? m.bEntryId : m.aEntryId;
        const closed = m.status === "closed";
        const yourSubmitted = isA ? m.aSubmittedAt : m.bSubmittedAt;
        const base = { roundLabel: r.label, roundStatus: r.status, isPreliminary: r.key === "preliminary", decidedBy: m.decidedBy };
        if (m.isBye) return { ...base, opponent: "Bye", state: "bye" as const, yourScore: null, theirScore: null } satisfies MatchLine;
        const opponent = oppId ? (nameOf.get(oppId) ?? "Opponent") : isA ? m.bSource : m.aSource;
        if (closed) {
          const won = m.winnerEntryId === entry.id;
          return { ...base, opponent, state: won ? ("won" as const) : ("lost" as const), yourScore: isA ? m.aScore : m.bScore, theirScore: isA ? m.bScore : m.aScore } satisfies MatchLine;
        }
        const state = !oppId ? ("waiting" as const) : yourSubmitted ? ("played" as const) : ("to_play" as const);
        return { ...base, opponent, state, yourScore: yourSubmitted ? (isA ? m.aScore : m.bScore) : null, theirScore: null } satisfies MatchLine;
      })
      .filter((x): x is MatchLine => x !== null);
    const order = new Map(rounds.map((r) => [r.label, r.position]));
    lines.sort((a, b) => (order.get(a.roundLabel) ?? 0) - (order.get(b.roundLabel) ?? 0));

    // a player who won a match that feeds a not-yet-open next match has that match on record already (the next row);
    // a player waiting on the preliminary result sees "Winner of ..." until it is known.
    const finalClosed = rounds.length > 0 && rounds[rounds.length - 1].status === "closed";
    const champion = finalClosed && entry.finalPosition === 1;
    const status: OutputType["status"] = champion ? "champion" : entry.active ? "in_bracket" : "eliminated";

    return {
      bracketReady: true,
      mine: {
        rank: ranking.rank,
        of: bracket.participantCount,
        score: ranking.score,
        timeMs: ranking.timeMs,
        played: ranking.played,
        tieNote: ranking.tieNote,
        qualification: ranking.qualification as "direct" | "bye" | "preliminary",
        seed: ranking.seed,
        openingRound: rounds.find((r) => r.key !== "preliminary")?.label ?? "",
      },
      matches: lines,
      status,
    } satisfies OutputType;
  });
}
