// Pure knockout-bracket maths for the Quiz Arena. No database, no randomness unless a seeded generator is passed in,
// so the server, the screens and the automated tests all agree.
//
// How a competition field of N confirmed participants is turned into a bracket:
//  * N < 2: no bracket is possible.
//  * N <= 128: the opening round is the smallest power of two that holds everyone (2, 4, 8, 16, 32, 64 or 128).
//    The empty places are byes, given to the best-ranked participants first.
//  * N > 128 and not a power of two: a preliminary stage cuts the field down to the next LOWER power of two P.
//    With m = N - P preliminary matches, the top (P - m) participants go straight through and the other 2m play the
//    preliminary matches (best-ranked vs worst-ranked). The m winners join the direct qualifiers to fill P places.
//    e.g. N = 150: P = 128, m = 22, 106 go straight through, 44 play 22 matches. N = 129: m = 1, 127 go through.
//  * N > 128 and a power of two (256, 512, ...): no preliminary stage, the opening round is simply a Round of N.

export const isPow2 = (n: number): boolean => Number.isInteger(n) && n >= 1 && Math.pow(2, Math.round(Math.log2(n))) === n;

export const ceilPow2 = (n: number): number => {
  let p = 1;
  while (p < n) p *= 2;
  return p;
};

export const floorPow2 = (n: number): number => {
  let p = 1;
  while (p * 2 <= n) p *= 2;
  return p;
};

export const DIRECT_LIMIT = 128;

export type SlotSource =
  | { kind: "seed"; seed: number }
  | { kind: "winner"; round: number; matchNo: number }
  | { kind: "bye" };

export type PlannedMatch = { matchNo: number; a: SlotSource; b: SlotSource; isBye: boolean };
export type PlannedRound = { index: number; key: string; label: string; entrants: number; preliminary: boolean; matches: PlannedMatch[] };
export type Qualification = "direct" | "bye" | "preliminary";

export type BracketPlan = {
  participantCount: number;
  openingSize: number;
  openingRoundKey: string;
  preliminaryMatches: number;
  byes: number;
  directQualifiers: number;
  rounds: PlannedRound[];
  // by seed (index 0 = seed 1): how each participant enters the bracket
  qualification: Qualification[];
};

export const roundLabel = (entrants: number, preliminary = false): string =>
  preliminary ? "Preliminary round" : entrants === 2 ? "Final" : entrants === 4 ? "Semi-finals" : entrants === 8 ? "Quarter-finals" : `Round of ${entrants}`;

export const roundKey = (entrants: number, preliminary = false): string => (preliminary ? "preliminary" : `r${entrants}`);

// Which of the competition's EXISTING question sets a round draws from. Rounds with 16 or more entrants (and the
// preliminary round) use the quarter-final set; semi-finals use the semi-final set; the final uses the final set.
export const poolStageFor = (entrants: number, preliminary: boolean): "quarter_final" | "semi_final" | "final" =>
  preliminary ? "quarter_final" : entrants === 2 ? "final" : entrants === 4 ? "semi_final" : "quarter_final";

// Standard seeding order for a bracket of `size` places: 1 meets `size`, 2 meets `size - 1`, and so on, and the
// top seeds can only meet in the late rounds.
export const seedOrder = (size: number): number[] => {
  let order = [1, 2];
  while (order.length < size) {
    const next = order.length * 2;
    order = order.flatMap((s) => [s, next + 1 - s]);
  }
  return size === 1 ? [1] : order;
};

export function planBracket(n: number): BracketPlan | null {
  if (!Number.isInteger(n) || n < 2) return null;

  const preliminaryNeeded = n > DIRECT_LIMIT && !isPow2(n);
  const openingSize = preliminaryNeeded ? floorPow2(n) : ceilPow2(n);
  const m = preliminaryNeeded ? n - openingSize : 0;
  const direct = preliminaryNeeded ? openingSize - m : n;
  const byes = preliminaryNeeded ? 0 : openingSize - n;

  const rounds: PlannedRound[] = [];

  if (m > 0) {
    const matches: PlannedMatch[] = [];
    for (let k = 1; k <= m; k++) {
      matches.push({ matchNo: k, a: { kind: "seed", seed: direct + k }, b: { kind: "seed", seed: n + 1 - k }, isBye: false });
    }
    rounds.push({ index: 0, key: roundKey(0, true), label: roundLabel(0, true), entrants: 2 * m, preliminary: true, matches });
  }

  // opening main round
  const order = seedOrder(openingSize);
  const slotSource = (s: number): SlotSource => {
    if (preliminaryNeeded) return s <= direct ? { kind: "seed", seed: s } : { kind: "winner", round: 0, matchNo: s - direct };
    return s <= n ? { kind: "seed", seed: s } : { kind: "bye" };
  };
  const opening: PlannedMatch[] = [];
  for (let i = 0; i < openingSize / 2; i++) {
    const a = slotSource(order[2 * i]);
    const b = slotSource(order[2 * i + 1]);
    opening.push({ matchNo: i + 1, a, b, isBye: a.kind === "bye" || b.kind === "bye" });
  }
  let size = openingSize;
  rounds.push({ index: rounds.length, key: roundKey(size), label: roundLabel(size), entrants: size, preliminary: false, matches: opening });

  // later rounds: the winners of matches 2j-1 and 2j meet in match j
  while (size > 2) {
    size /= 2;
    const prev = rounds[rounds.length - 1];
    const matches: PlannedMatch[] = [];
    for (let j = 1; j <= size / 2; j++) {
      matches.push({
        matchNo: j,
        a: { kind: "winner", round: prev.index, matchNo: 2 * j - 1 },
        b: { kind: "winner", round: prev.index, matchNo: 2 * j },
        isBye: false,
      });
    }
    rounds.push({ index: rounds.length, key: roundKey(size), label: roundLabel(size), entrants: size, preliminary: false, matches });
  }

  const qualification: Qualification[] = [];
  for (let s = 1; s <= n; s++) {
    if (preliminaryNeeded) qualification.push(s <= direct ? "direct" : "preliminary");
    else qualification.push(s <= byes ? "bye" : "direct");
  }

  return {
    participantCount: n,
    openingSize,
    openingRoundKey: roundKey(openingSize),
    preliminaryMatches: m,
    byes,
    directQualifiers: direct,
    rounds,
    qualification,
  };
}

// ---------- seeded random numbers (so every draw can be reproduced and audited) ----------

export const hashSeed = (s: string): number => {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0) ^ (h1 >>> 0);
};

export const makeRng = (seed: string): (() => number) => {
  let a = hashSeed(seed) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const shuffled = <T,>(items: T[], rng: () => number): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

// ---------- ranking the qualifying round ----------

export type RankInput = { entryId: number; score: number; timeMs: number | null; played: boolean };
export type RankedRow = RankInput & { rank: number; effectiveTimeMs: number; tieNote: string | null };
export type DrawRecord = { entryIds: number[]; order: number[]; subject: string };

// The competition's existing scoring and tie-break rules: more correct answers first, then the faster time.
// A participant who didn't play scores 0 with the full time limit. Anyone still tied after score AND time is separated
// by a random draw, and each draw is returned so it can be recorded.
export function rankEntries(rows: RankInput[], limitMs: number, rng: () => number): { ranked: RankedRow[]; draws: DrawRecord[] } {
  const base = rows
    .map((r) => ({ ...r, effectiveTimeMs: r.timeMs ?? limitMs }))
    .sort((a, b) => b.score - a.score || a.effectiveTimeMs - b.effectiveTimeMs || a.entryId - b.entryId);

  const draws: DrawRecord[] = [];
  const out: Omit<RankedRow, "rank">[] = [];
  let i = 0;
  while (i < base.length) {
    let j = i;
    while (j + 1 < base.length && base[j + 1].score === base[i].score && base[j + 1].effectiveTimeMs === base[i].effectiveTimeMs) j++;
    const group = base.slice(i, j + 1);
    if (group.length > 1) {
      const order = shuffled(group, rng);
      draws.push({
        entryIds: group.map((g) => g.entryId),
        order: order.map((g) => g.entryId),
        subject: `Ranks ${i + 1}-${j + 1}: tied on ${group[0].score} point(s) and the same time`,
      });
      for (const g of order) out.push({ ...g, tieNote: "Tied on score and time, separated by a random draw" });
    } else {
      out.push({ ...group[0], tieNote: null });
    }
    i = j + 1;
  }
  // mark participants who were tied on score but separated by time
  for (let k = 0; k < out.length; k++) {
    if (out[k].tieNote) continue;
    const sameScore = (o?: { score: number }) => !!o && o.score === out[k].score;
    if (sameScore(out[k - 1]) || sameScore(out[k + 1])) out[k] = { ...out[k], tieNote: "Tied on score, separated by time" };
  }
  return { ranked: out.map((r, idx) => ({ ...r, rank: idx + 1 })), draws };
}

// ---------- deciding one match ----------

export type Side = { score: number; timeMs: number; submitted: boolean };
export type Decision = { winner: "a" | "b"; by: "score" | "time" | "draw" | "walkover"; draw?: { order: ("a" | "b")[] } };

export function decideMatch(a: Side, b: Side, rng: () => number): Decision {
  if (a.submitted !== b.submitted) return { winner: a.submitted ? "a" : "b", by: "walkover" };
  if (a.score !== b.score) return { winner: a.score > b.score ? "a" : "b", by: "score" };
  if (a.timeMs !== b.timeMs) return { winner: a.timeMs < b.timeMs ? "a" : "b", by: "time" };
  const order = shuffled<"a" | "b">(["a", "b"], rng);
  return { winner: order[0], by: "draw", draw: { order } };
}

// ---------- final placings ----------

export type PlacingInput = { entryId: number; exitRound: number; score: number; timeMs: number; rank: number };

// Champion = exitRound is the number of rounds. Everyone else is placed by how far they got, then by their score in the
// match they lost (faster time breaks ties), then by their qualifying rank.
export const orderPlacings = (rows: PlacingInput[]): number[] =>
  [...rows]
    .sort((a, b) => b.exitRound - a.exitRound || b.score - a.score || a.timeMs - b.timeMs || a.rank - b.rank)
    .map((r) => r.entryId);

// ---------- simulation (used by the tests to prove the plan is complete and consistent) ----------

export function simulateBracket(plan: BracketPlan, pickWinner: (a: number, b: number) => number) {
  const winners: Record<string, number> = {};
  const key = (round: number, matchNo: number) => `${round}:${matchNo}`;
  const resolve = (src: SlotSource): number | null =>
    src.kind === "seed" ? src.seed : src.kind === "bye" ? null : winners[key(src.round, src.matchNo)];
  let playedMatches = 0;
  const appearances: number[] = [];
  const lostIn: Record<number, number> = {};
  for (const r of plan.rounds) {
    for (const m of r.matches) {
      const a = resolve(m.a);
      const b = resolve(m.b);
      if (m.a.kind === "seed") appearances.push(m.a.seed);
      if (m.b.kind === "seed") appearances.push(m.b.seed);
      if (a === null || b === null) {
        winners[key(r.index, m.matchNo)] = (a ?? b) as number; // a bye
      } else {
        const w = pickWinner(a, b);
        winners[key(r.index, m.matchNo)] = w;
        lostIn[w === a ? b : a] = r.index;
        playedMatches++;
      }
    }
  }
  const last = plan.rounds[plan.rounds.length - 1];
  return { champion: winners[key(last.index, 1)], playedMatches, appearances, lostIn };
}
