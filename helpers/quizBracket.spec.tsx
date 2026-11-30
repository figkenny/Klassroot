import {
  ceilPow2,
  decideMatch,
  floorPow2,
  isPow2,
  makeRng,
  orderPlacings,
  planBracket,
  poolStageFor,
  rankEntries,
  roundLabel,
  seedOrder,
  simulateBracket,
  type BracketPlan,
} from "./quizBracket";

const plan = (n: number): BracketPlan => {
  const p = planBracket(n);
  if (!p) throw new Error(`no plan for ${n}`);
  return p;
};

const seedsIn = (p: BracketPlan) =>
  p.rounds.flatMap((r) => r.matches.flatMap((m) => [m.a, m.b])).flatMap((s) => (s.kind === "seed" ? [s.seed] : []));

describe("power-of-two helpers", () => {
  it("recognises powers of two and rounds up and down", () => {
    expect([1, 2, 4, 128, 256, 4096].every(isPow2)).toBe(true);
    expect([0, 3, 6, 129, 150, 1000].some(isPow2)).toBe(false);
    expect(ceilPow2(129)).toBe(256);
    expect(ceilPow2(128)).toBe(128);
    expect(floorPow2(129)).toBe(128);
    expect(floorPow2(150)).toBe(128);
    expect(floorPow2(300)).toBe(256);
  });
  it("builds the standard seeding order", () => {
    expect(seedOrder(2)).toEqual([1, 2]);
    expect(seedOrder(4)).toEqual([1, 4, 2, 3]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });
});

describe("fewer than 2 participants", () => {
  it("cannot make a bracket", () => {
    for (const n of [0, 1, -3, Number.NaN, 1.5]) expect(planBracket(n)).toBeNull();
  });
  it("2 participants play a single final", () => {
    const p = plan(2);
    expect(p.openingSize).toBe(2);
    expect(p.rounds.length).toBe(1);
    expect(p.rounds[0].label).toBe("Final");
    expect(p.byes).toBe(0);
    expect(p.preliminaryMatches).toBe(0);
  });
});

describe("exact powers of two", () => {
  it("need no byes and no preliminary stage", () => {
    for (const n of [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024]) {
      const p = plan(n);
      expect(p.openingSize).toBe(n);
      expect(p.byes).toBe(0);
      expect(p.preliminaryMatches).toBe(0);
      expect(p.directQualifiers).toBe(n);
      expect(p.rounds[0].preliminary).toBe(false);
    }
  });
  it("names the rounds from the opening round down to the final", () => {
    expect(plan(128).rounds.map((r) => r.label)).toEqual([
      "Round of 128", "Round of 64", "Round of 32", "Round of 16", "Quarter-finals", "Semi-finals", "Final",
    ]);
    expect(plan(256).rounds[0].label).toBe("Round of 256");
  });
});

describe("counts just above a power of two (128 or fewer): byes for the top seeds", () => {
  it("5 participants: 8-place bracket with 3 byes for seeds 1-3", () => {
    const p = plan(5);
    expect(p.openingSize).toBe(8);
    expect(p.byes).toBe(3);
    expect(p.preliminaryMatches).toBe(0);
    expect(p.rounds.map((r) => r.label)).toEqual(["Quarter-finals", "Semi-finals", "Final"]);
    const byeSeeds = p.rounds[0].matches.filter((m) => m.isBye).flatMap((m) => [m.a, m.b]).flatMap((s) => (s.kind === "seed" ? [s.seed] : []));
    expect(byeSeeds.sort()).toEqual([1, 2, 3]);
    expect(p.qualification).toEqual(["bye", "bye", "bye", "direct", "direct"]);
  });
  it("uses the smallest bracket that fits and the right number of byes", () => {
    const cases: [number, number, number][] = [[3, 4, 1], [9, 16, 7], [17, 32, 15], [33, 64, 31], [65, 128, 63], [100, 128, 28], [127, 128, 1]];
    for (const [n, size, byes] of cases) {
      const p = plan(n);
      expect(p.openingSize).toBe(size);
      expect(p.byes).toBe(byes);
      expect(p.preliminaryMatches).toBe(0);
      expect(p.qualification.filter((q) => q === "bye").length).toBe(byes);
    }
  });
  it("byes go to the best-ranked seeds only", () => {
    const p = plan(100);
    expect(p.qualification.slice(0, 28).every((q) => q === "bye")).toBe(true);
    expect(p.qualification.slice(28).every((q) => q === "direct")).toBe(true);
  });
});

describe("more than 128 participants: a preliminary stage down to the next lower power of two", () => {
  it("150 participants: 106 go straight to the Round of 128, 44 play 22 preliminary matches", () => {
    const p = plan(150);
    expect(p.openingSize).toBe(128);
    expect(p.preliminaryMatches).toBe(22);
    expect(p.directQualifiers).toBe(106);
    expect(p.byes).toBe(0);
    expect(p.rounds[0].preliminary).toBe(true);
    expect(p.rounds[0].matches.length).toBe(22);
    expect(p.rounds[1].label).toBe("Round of 128");
    expect(p.qualification.filter((q) => q === "direct").length).toBe(106);
    expect(p.qualification.filter((q) => q === "preliminary").length).toBe(44);
    // the cutoff: seed 106 is the last direct qualifier, seed 107 the first preliminary player
    expect(p.qualification[105]).toBe("direct");
    expect(p.qualification[106]).toBe("preliminary");
    // best of the preliminary group plays the worst: seed 107 v seed 150, seed 128 v seed 129
    expect(p.rounds[0].matches[0].a).toEqual({ kind: "seed", seed: 107 });
    expect(p.rounds[0].matches[0].b).toEqual({ kind: "seed", seed: 150 });
    expect(p.rounds[0].matches[21].a).toEqual({ kind: "seed", seed: 128 });
    expect(p.rounds[0].matches[21].b).toEqual({ kind: "seed", seed: 129 });
  });
  it("129 participants: the top 127 advance and the remaining 2 play for the last place", () => {
    const p = plan(129);
    expect(p.openingSize).toBe(128);
    expect(p.preliminaryMatches).toBe(1);
    expect(p.directQualifiers).toBe(127);
    expect(p.rounds[0].matches).toEqual([
      { matchNo: 1, a: { kind: "seed", seed: 128 }, b: { kind: "seed", seed: 129 }, isBye: false },
    ]);
    // the preliminary winner fills the last (128th) place in the Round of 128
    const feeds = p.rounds[1].matches.flatMap((m) => [m.a, m.b]).filter((s) => s.kind === "winner");
    expect(feeds).toEqual([{ kind: "winner", round: 0, matchNo: 1 }]);
  });
  it("just above larger powers of two", () => {
    const shape = (n: number) => {
      const p = plan(n);
      return [p.openingSize, p.preliminaryMatches, p.directQualifiers];
    };
    expect(shape(257)).toEqual([256, 1, 255]);
    expect(shape(300)).toEqual([256, 44, 212]);
    expect(shape(1000)).toEqual([512, 488, 24]);
    // just below a power of two, the field is cut down to the LOWER power of two: 254 play 127 matches, 1 goes straight through
    expect(shape(255)).toEqual([128, 127, 1]);
  });
  it("is never capped at 128 and never leaves anyone out", () => {
    for (const n of [129, 200, 255, 256, 257, 511, 512, 513, 1000, 4097, 10000]) {
      const p = plan(n);
      expect(p.openingSize).toBeGreaterThanOrEqual(128);
      expect(p.participantCount).toBe(n);
      expect(p.qualification.length).toBe(n);
    }
  });
});

describe("every confirmed participant is accounted for", () => {
  const counts = [...Array.from({ length: 300 }, (_, i) => i + 2), 511, 512, 513, 1000, 2047, 2048, 2049, 4097];
  it("each seed appears exactly once, and direct + 2 x preliminary = everyone", () => {
    for (const n of counts) {
      const p = plan(n);
      const seeds = seedsIn(p).sort((a, b) => a - b);
      expect(seeds).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      expect(p.directQualifiers + 2 * p.preliminaryMatches).toBe(n);
      expect(p.byes + n).toBe(p.preliminaryMatches > 0 ? p.openingSize + p.preliminaryMatches : p.openingSize);
    }
  });
  it("a single-elimination bracket always has exactly N-1 real matches and one champion", () => {
    for (const n of counts) {
      const p = plan(n);
      const best = simulateBracket(p, (a, b) => Math.min(a, b));
      expect(best.playedMatches).toBe(n - 1);
      expect(best.champion).toBe(1);
      const worst = simulateBracket(p, (a, b) => Math.max(a, b));
      expect(worst.playedMatches).toBe(n - 1);
      expect(worst.champion).toBe(n);
      // everyone except the champion loses exactly once
      expect(Object.keys(worst.lostIn).length).toBe(n - 1);
    }
  });
  it("only match winners advance (an upset in the preliminary round carries through)", () => {
    const p = plan(150);
    // seed 150 beats everyone it meets
    const r = simulateBracket(p, (a, b) => (a === 150 ? a : b === 150 ? b : Math.min(a, b)));
    expect(r.champion).toBe(150);
    expect(r.lostIn[107]).toBe(0); // lost its preliminary match to seed 150
  });
  it("round sizes halve down to the final", () => {
    for (const n of [7, 33, 129, 150, 300]) {
      const sizes = plan(n).rounds.filter((r) => !r.preliminary).map((r) => r.matches.length);
      for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBe(sizes[i - 1] / 2);
      expect(sizes[sizes.length - 1]).toBe(1);
    }
  });
});

describe("ranking the qualifying round", () => {
  const rng = () => makeRng("test-seed");
  it("ranks by score, then faster time, and puts people who did not play last", () => {
    const { ranked } = rankEntries(
      [
        { entryId: 1, score: 5, timeMs: 90_000, played: true },
        { entryId: 2, score: 7, timeMs: 200_000, played: true },
        { entryId: 3, score: 5, timeMs: 80_000, played: true },
        { entryId: 4, score: 0, timeMs: null, played: false },
        { entryId: 5, score: 0, timeMs: 10_000, played: true },
      ],
      300_000,
      rng()
    );
    expect(ranked.map((r) => r.entryId)).toEqual([2, 3, 1, 5, 4]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(ranked[1].tieNote).toBe("Tied on score, separated by time");
    expect(ranked[0].tieNote).toBeNull();
  });
  it("breaks a tie on score AND time with a recorded random draw that can be reproduced", () => {
    const rows = [1, 2, 3, 4].map((id) => ({ entryId: id, score: 6, timeMs: 100_000, played: true }));
    const a = rankEntries(rows, 300_000, makeRng("same"));
    const b = rankEntries(rows, 300_000, makeRng("same"));
    expect(a.ranked.map((r) => r.entryId)).toEqual(b.ranked.map((r) => r.entryId));
    expect(a.draws.length).toBe(1);
    expect(a.draws[0].entryIds).toEqual([1, 2, 3, 4]);
    expect([...a.draws[0].order].sort()).toEqual([1, 2, 3, 4]);
    expect(a.draws[0].order).toEqual(a.ranked.map((r) => r.entryId));
    expect(a.ranked.every((r) => r.tieNote === "Tied on score and time, separated by a random draw")).toBe(true);
    const c = rankEntries(rows, 300_000, makeRng("another"));
    expect(c.ranked.length).toBe(4);
  });
  it("a tie straddling the qualification cutoff is settled by the draw and ranks stay unique", () => {
    // 150 players: ranks 106 and 107 are tied on score and time (the cutoff for direct entry)
    const rows = Array.from({ length: 150 }, (_, i) => ({ entryId: i + 1, score: 100 - Math.min(i, 105), timeMs: 60_000, played: true }));
    // players 106..150 all share the same score and time
    const { ranked, draws } = rankEntries(rows, 300_000, makeRng("cutoff"));
    expect(new Set(ranked.map((r) => r.rank)).size).toBe(150);
    expect(draws.length).toBe(1);
    expect(draws[0].entryIds.length).toBe(45);
    const p = plan(150);
    const direct = ranked.slice(0, p.directQualifiers).map((r) => r.entryId);
    const prelim = ranked.slice(p.directQualifiers).map((r) => r.entryId);
    expect(direct.length).toBe(106);
    expect(prelim.length).toBe(44);
    expect(new Set([...direct, ...prelim]).size).toBe(150);
  });
});

describe("deciding a match", () => {
  const rng = () => makeRng("match");
  it("higher score wins", () => {
    expect(decideMatch({ score: 8, timeMs: 90_000, submitted: true }, { score: 6, timeMs: 10_000, submitted: true }, rng())).toEqual({ winner: "a", by: "score" });
  });
  it("equal score: the faster time wins", () => {
    expect(decideMatch({ score: 6, timeMs: 90_000, submitted: true }, { score: 6, timeMs: 80_000, submitted: true }, rng())).toEqual({ winner: "b", by: "time" });
  });
  it("only the player who played wins by walkover", () => {
    expect(decideMatch({ score: 0, timeMs: 300_000, submitted: false }, { score: 1, timeMs: 250_000, submitted: true }, rng())).toEqual({ winner: "b", by: "walkover" });
    expect(decideMatch({ score: 3, timeMs: 100_000, submitted: true }, { score: 0, timeMs: 300_000, submitted: false }, rng())).toEqual({ winner: "a", by: "walkover" });
  });
  it("equal score and time: a recorded random draw", () => {
    const d = decideMatch({ score: 5, timeMs: 100_000, submitted: true }, { score: 5, timeMs: 100_000, submitted: true }, makeRng("x"));
    expect(d.by).toBe("draw");
    expect(d.draw?.order[0]).toBe(d.winner);
    const again = decideMatch({ score: 5, timeMs: 100_000, submitted: true }, { score: 5, timeMs: 100_000, submitted: true }, makeRng("x"));
    expect(again.winner).toBe(d.winner);
  });
  it("neither player played: still decided, by draw", () => {
    const d = decideMatch({ score: 0, timeMs: 300_000, submitted: false }, { score: 0, timeMs: 300_000, submitted: false }, rng());
    expect(d.by).toBe("draw");
  });
});

describe("final placings and naming", () => {
  it("orders by how far people got, then their score in the match they lost, then qualifying rank", () => {
    const order = orderPlacings([
      { entryId: 10, exitRound: 3, score: 6, timeMs: 1, rank: 4 }, // champion (exitRound = number of rounds)
      { entryId: 11, exitRound: 2, score: 7, timeMs: 1, rank: 1 }, // lost the final
      { entryId: 12, exitRound: 1, score: 5, timeMs: 9, rank: 2 },
      { entryId: 13, exitRound: 1, score: 5, timeMs: 3, rank: 3 }, // same score, faster
      { entryId: 14, exitRound: 1, score: 2, timeMs: 3, rank: 5 },
    ]);
    expect(order).toEqual([10, 11, 13, 12, 14]);
  });
  it("uses the existing question sets for each round", () => {
    expect(poolStageFor(2, false)).toBe("final");
    expect(poolStageFor(4, false)).toBe("semi_final");
    expect(poolStageFor(8, false)).toBe("quarter_final");
    expect(poolStageFor(128, false)).toBe("quarter_final");
    expect(poolStageFor(44, true)).toBe("quarter_final");
    expect(roundLabel(16)).toBe("Round of 16");
    expect(roundLabel(44, true)).toBe("Preliminary round");
  });
  it("random numbers are repeatable and between 0 and 1", () => {
    const a = makeRng("abc");
    const b = makeRng("abc");
    for (let i = 0; i < 50; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x >= 0 && x < 1).toBe(true);
    }
  });
});
