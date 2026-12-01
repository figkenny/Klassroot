import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Skeleton } from "./Skeleton";
import { getMyBracket } from "../endpoints/quiz/my_bracket_GET.schema";
import type { QuizCompetition } from "../endpoints/quiz/list_GET.schema";
import arena from "./QuizArena.module.css";
import styles from "./QuizBracket.module.css";

const qualText = (q: "direct" | "bye" | "preliminary", opening: string) =>
  q === "preliminary" ? "You play a preliminary match to reach the main bracket" : q === "bye" ? `You have a bye: you go straight through the ${opening}` : `You qualified directly for the ${opening}`;
const how: Record<string, string> = { score: "higher score", time: "faster time", draw: "random draw", bye: "bye", walkover: "opponent did not play" };

// What a participant sees: their qualifying score and rank, how they qualified, and every match they have been drawn in.
export const QuizMyBracket = ({ c, onPlayMatch }: { c: QuizCompetition; onPlayMatch: (id: number) => void }) => {
  const q = useQuery({ queryKey: ["quiz", "mybracket", c.id, c.stage, c.roundOpen], queryFn: () => getMyBracket(c.id) });
  if (!q.data) return <Skeleton style={{ height: 70 }} />;
  const d = q.data;

  if (!d.bracketReady) {
    return (
      <p className={arena.muted}>
        {c.stage === "registration"
          ? "You're in. Enrolment is still open."
          : c.stage === "enrolment_closed"
            ? `Enrolment is closed with ${c.confirmedCount ?? c.entryCount} confirmed participants. The qualifying round comes next.`
            : c.stage === "state_round"
              ? c.roundOpen
                ? "The qualifying round is live. Your score and time decide your rank and where you start in the bracket."
                : "The qualifying round is closed. Your rank and bracket place appear here soon."
              : "Your bracket place will appear here."}
      </p>
    );
  }
  const m = d.mine;
  const toPlay = d.matches.find((x) => x.state === "to_play" && x.roundStatus === "open");

  return (
    <div className={arena.stack}>
      {m && (
        <div className={styles.me}>
          <span>Your qualifying result</span>
          <b>Rank {m.rank} of {m.of}</b>
          <span>
            {m.played ? `${m.score} point(s)${m.timeMs !== null ? ` in ${Math.round(m.timeMs / 1000)}s` : ""}` : "You did not play the qualifying round (0 points)"}
            {m.tieNote ? ` · ${m.tieNote}` : ""}
          </span>
          <span>{qualText(m.qualification, m.openingRound)}</span>
        </div>
      )}
      {d.status === "champion" && <p className={arena.title}>🏆 Champion!</p>}
      {d.status === "eliminated" && <p className={arena.muted}>You are out of the competition. Thanks for playing!</p>}
      {toPlay && (
        <Button onClick={() => onPlayMatch(c.id)}><Trophy size={16} /> Play your {toPlay.roundLabel} match vs {toPlay.opponent}</Button>
      )}
      {d.matches.length > 0 && (
        <div className={arena.stack}>
          <strong>Your matches</strong>
          {d.matches.map((x, i) => (
            <div key={i} className={styles.line}>
              <div className={styles.lineMain}>
                <span className={styles.name}>{x.roundLabel}{x.isPreliminary ? " (preliminary)" : ""}</span>
                <span className={arena.muted}>{x.state === "bye" ? "Bye" : `vs ${x.opponent}`}{x.decidedBy && x.state !== "bye" ? ` · decided by ${how[x.decidedBy] ?? x.decidedBy}` : ""}</span>
              </div>
              <div className={styles.lineSide}>
                {x.state === "won" && <Badge variant="success">Won</Badge>}
                {x.state === "lost" && <Badge variant="destructive">Lost</Badge>}
                {x.state === "bye" && <Badge variant="success">Bye</Badge>}
                {x.state === "to_play" && <Badge variant={x.roundStatus === "open" ? "warning" : "outline"}>{x.roundStatus === "open" ? "Play now" : "Upcoming"}</Badge>}
                {x.state === "played" && <Badge variant="secondary">Played, awaiting result</Badge>}
                {x.state === "waiting" && <Badge variant="outline">Waiting for opponent</Badge>}
                {x.yourScore !== null && <span className={arena.muted}>{x.theirScore !== null ? `${x.yourScore} - ${x.theirScore}` : `you: ${x.yourScore}`}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};