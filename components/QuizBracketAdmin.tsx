import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { Skeleton } from "./Skeleton";
import { Switch } from "./Switch";
import { getAdminQuizBracket } from "../endpoints/admin/quiz_bracket_GET.schema";
import { postAdminQuizBracket } from "../endpoints/admin/quiz_bracket_POST.schema";
import type { QuizCompetition } from "../endpoints/quiz/list_GET.schema";
import arena from "./QuizArena.module.css";
import styles from "./QuizBracket.module.css";

const qualLabel = { direct: "Direct", bye: "Bye", preliminary: "Preliminary" } as const;
const decidedLabel: Record<string, string> = { score: "higher score", time: "faster time", draw: "random draw", bye: "bye", walkover: "opponent did not play" };
const poolLabel: Record<string, string> = { state_round: "qualifying questions", quarter_final: "quarter-final questions", semi_final: "semi-final questions", final: "final questions" };
const secs = (ms: number | null) => (ms === null ? "-" : `${Math.round(ms / 1000)}s`);

// Everything an admin needs to run a knockout competition: the controls, the enrolment count, qualification rankings,
// the bracket (size, preliminary matches, byes), every stage and match result, the random draws, and who is still in.
export const QuizBracketAdmin = ({ c }: { c: QuizCompetition }) => {
  const qc = useQueryClient();
  const [view, setView] = useState<"rankings" | "matches" | "draws">("rankings");
  const [roundId, setRoundId] = useState<number | undefined>(undefined);
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["quiz", "bracket", c.id, view, roundId ?? 0, page, c.stage, c.roundOpen],
    queryFn: () => getAdminQuizBracket({ competitionId: c.id, view, roundId, page }),
  });
  const run = useMutation({
    mutationFn: postAdminQuizBracket,
    onSuccess: (r) => {
      toast.success(r.message);
      qc.invalidateQueries({ queryKey: ["quiz"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const d = q.data;
  const finished = c.stage === "completed" || c.stage === "cancelled";
  const nextRound = d?.rounds.find((r) => r.status === "pending");
  const openRound = d?.rounds.find((r) => r.status === "open");
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;

  return (
    <div className={arena.stack}>
      {!d ? (
        <Skeleton style={{ height: 120 }} />
      ) : (
        <>
          <div className={styles.stats}>
            <div className={styles.stat}><b>{d.competition.confirmedCount}</b><span>{d.competition.enrolmentClosed ? "Confirmed participants" : "Entered so far"}</span></div>
            <div className={styles.stat}><b>{d.competition.qualifyingPlayed}</b><span>Played qualifying</span></div>
            <div className={styles.stat}><b>{d.bracket ? d.bracket.openingSize : "-"}</b><span>Bracket size</span></div>
            <div className={styles.stat}><b>{d.advancing}</b><span>{d.bracket ? "Still in" : "Currently entered"}</span></div>
            {d.bracket && (
              <>
                <div className={styles.stat}><b>{d.bracket.preliminaryMatches}</b><span>Preliminary matches</span></div>
                <div className={styles.stat}><b>{d.bracket.directQualifiers}</b><span>Direct qualifiers</span></div>
                <div className={styles.stat}><b>{d.bracket.byes}</b><span>Byes</span></div>
                <div className={styles.stat}><b>{d.bracket.seeded ? "On" : "Off"}</b><span>Seeding</span></div>
              </>
            )}
          </div>

          {!finished && (
            <div className={arena.row}>
              {c.stage === "registration" && (
                <>
                  <Button disabled={run.isPending} onClick={() => confirm(`Close enrolment now? ${d.competition.confirmedCount} participant(s) are entered. No one can join afterwards and this cannot be undone.`) && run.mutate({ action: "close_enrolment", competitionId: c.id })}>
                    Close enrolment ({d.competition.confirmedCount} entered)
                  </Button>
                  <label className={arena.row}>
                    <Switch checked={d.competition.seeded} onCheckedChange={(v) => run.mutate({ action: "set_seeded", competitionId: c.id, seeded: v })} />
                    <span className={arena.muted}>Seed the bracket (best-ranked get byes)</span>
                  </label>
                </>
              )}
              {c.stage === "enrolment_closed" && (
                <Button disabled={run.isPending} onClick={() => run.mutate({ action: "open_round", competitionId: c.id })}>Open the qualifying round</Button>
              )}
              {c.stage === "state_round" && c.roundOpen && (
                <Button disabled={run.isPending} onClick={() => confirm("Close the qualifying round? Everyone is ranked and the bracket is built automatically. This cannot be redone.") && run.mutate({ action: "close_round", competitionId: c.id })}>
                  Close qualifying round & build the bracket
                </Button>
              )}
              {c.stage === "knockout" && !c.roundOpen && nextRound && (
                <Button disabled={run.isPending} onClick={() => run.mutate({ action: "open_round", competitionId: c.id })}>Open the {nextRound.label}</Button>
              )}
              {c.stage === "knockout" && c.roundOpen && openRound && (
                <Button disabled={run.isPending} onClick={() => confirm(`Close the ${openRound.label}? Matches are decided and only the winners advance.`) && run.mutate({ action: "close_round", competitionId: c.id })}>
                  Close the {openRound.label} & advance winners
                </Button>
              )}
            </div>
          )}
          {c.stage === "enrolment_closed" && d.competition.confirmedCount < 2 && (
            <p className={styles.notice}>Only {d.competition.confirmedCount} participant(s) are confirmed. At least 2 are needed. Cancel the competition to refund everyone.</p>
          )}
          {c.stage === "state_round" && !d.bracket && (
            <p className={arena.muted}>The bracket is built automatically when you close the qualifying round. Participants who did not play score 0.</p>
          )}

          {d.rounds.length > 0 && (
            <div className={arena.stack}>
              <strong>Stages</strong>
              {d.rounds.map((r) => (
                <div key={r.id} className={styles.line}>
                  <div className={styles.lineMain}>
                    <span className={styles.name}>{r.label}</span>
                    <span className={arena.muted}>{r.entrants} players · {r.matches - r.byes} match(es){r.byes > 0 ? ` + ${r.byes} bye(s)` : ""} · {poolLabel[r.poolStage] ?? r.poolStage}</span>
                  </div>
                  <div className={styles.lineSide}>
                    <Badge variant={r.status === "closed" ? "success" : r.status === "open" ? "warning" : "outline"}>{r.status === "open" ? "LIVE" : r.status}</Badge>
                    <span className={arena.muted}>{r.decided} decided</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {d.bracket && (
            <div className={arena.stack}>
              <div className={arena.row}>
                <Button size="sm" variant={view === "rankings" ? "primary" : "outline"} onClick={() => { setView("rankings"); setPage(1); }}>Qualification rankings</Button>
                <Button size="sm" variant={view === "matches" ? "primary" : "outline"} onClick={() => { setView("matches"); setPage(1); }}>Match results</Button>
                <Button size="sm" variant={view === "draws" ? "primary" : "outline"} onClick={() => { setView("draws"); setPage(1); }}>Random draws</Button>
              </div>

              {view === "matches" && d.rounds.length > 0 && (
                <Select value={String(roundId ?? d.rounds.find((r) => r.status === "open")?.id ?? d.rounds.find((r) => r.status === "pending")?.id ?? d.rounds[d.rounds.length - 1].id)} onValueChange={(v) => { setRoundId(Number(v)); setPage(1); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{d.rounds.map((r) => <SelectItem key={r.id} value={String(r.id)}>{r.label}</SelectItem>)}</SelectContent>
                </Select>
              )}

              {view === "rankings" && d.rankings.map((r) => (
                <div key={r.rank} className={styles.line}>
                  <div className={styles.lineMain}>
                    <span className={styles.name}><span className={styles.rank}>#{r.rank}</span> {r.name}</span>
                    <span className={arena.muted}>{r.played ? `${r.score} pts · ${secs(r.timeMs)}` : "did not play · 0 pts"}{r.tieNote ? ` · ${r.tieNote}` : ""}</span>
                  </div>
                  <div className={styles.lineSide}>
                    <Badge variant={r.qualification === "preliminary" ? "warning" : "success"}>{qualLabel[r.qualification]}</Badge>
                    <span className={arena.muted}>{c.stage === "completed" ? `position ${r.finalPosition ?? "-"}` : r.stillIn ? "still in" : "out"}</span>
                  </div>
                </div>
              ))}

              {view === "matches" && d.matches.map((m) => (
                <div key={m.id} className={styles.line}>
                  <div className={styles.lineMain}>
                    {m.isBye ? (
                      <span className={styles.name}>#{m.matchNo} {m.a.name ?? m.b.name} · bye</span>
                    ) : (
                      <>
                        <span className={styles.name}>#{m.matchNo} {m.a.name ?? m.a.source}{m.a.score !== null ? ` (${m.a.score})` : ""}</span>
                        <span className={styles.name}>vs {m.b.name ?? m.b.source}{m.b.score !== null ? ` (${m.b.score})` : ""}</span>
                      </>
                    )}
                  </div>
                  <div className={styles.lineSide}>
                    {m.winner ? <span className={styles.win}>{m.winner}</span> : <Badge variant="outline">{m.status}</Badge>}
                    {m.decidedBy && <span className={arena.muted}>{decidedLabel[m.decidedBy] ?? m.decidedBy}</span>}
                  </div>
                </div>
              ))}

              {view === "draws" && (d.draws.length === 0 ? <p className={arena.muted}>No random draws were needed.</p> : d.draws.map((x) => (
                <div key={x.id} className={styles.line}>
                  <div className={styles.lineMain}>
                    <span className={styles.name}>{x.subject}</span>
                    <span className={arena.muted}>Drawn from: {x.names.slice(0, 8).join(", ")}{x.names.length > 8 ? ` +${x.names.length - 8} more` : ""}</span>
                  </div>
                  <span className={arena.muted}>{x.context === "match_tie" ? `winner: ${x.result[0]}` : `${x.result.length} ordered`}</span>
                </div>
              )))}

              {pages > 1 && (
                <div className={styles.pager}>
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                  <span className={arena.muted}>Page {page} of {pages} · {d.total} in total</span>
                  <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};