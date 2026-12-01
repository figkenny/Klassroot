import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RefreshCw, Trophy } from "lucide-react";
import { Badge } from "./Badge";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { Skeleton } from "./Skeleton";
import { Switch } from "./Switch";
import { Textarea } from "./Textarea";
import { useMe } from "../helpers/useMe";
import { formatNaira } from "../helpers/formatNaira";
import { PLAY_STAGES, stageLabel } from "../helpers/quizRules";
import { getQuizList, type QuizCompetition } from "../endpoints/quiz/list_GET.schema";
import { postQuizJoin } from "../endpoints/quiz/join_POST.schema";
import { postQuizPlay, type OutputType as PlayOut } from "../endpoints/quiz/play_POST.schema";
import { postQuizMatchPlay } from "../endpoints/quiz/match_play_POST.schema";
import { postAdminQuiz } from "../endpoints/admin/quiz_POST.schema";
import { postAdminQuizAi } from "../endpoints/admin/quiz_ai_POST.schema";
import { QuizAdminTools, Standings } from "./QuizExtras";
import { QuizBanner } from "./QuizBanner";
import { SponsorAdmin, SponsorPanel } from "./SponsorQuiz";
import { QuizBracketAdmin } from "./QuizBracketAdmin";
import { QuizMyBracket } from "./QuizMyBracket";
import { useBatchedDrafting } from "../helpers/useBatchedDrafting";
import { InviteShare } from "./InviteShare";
import { settleInvites } from "../helpers/inviteStore";
import styles from "./QuizArena.module.css";

const useRefresh = () => {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["quiz"] });
    qc.invalidateQueries({ queryKey: ["me"] });
  };
};

// Which question set each stage name means in a knockout competition
const knockoutPools: [(typeof PLAY_STAGES)[number], string][] = [
  ["state_round", "Qualifying round"],
  ["quarter_final", "Preliminary round and rounds down to the quarter-finals"],
  ["semi_final", "Semi-finals"],
  ["final", "Final"],
];

const labelOf = (c: QuizCompetition) => (c.format === "knockout" && c.stage === "state_round" ? "Qualifying round" : (stageLabel[c.stage] ?? c.stage));

// One timed attempt. `match` plays a head-to-head knockout match; otherwise it is the qualifying / group round.
const Play = ({ id, match, onDone }: { id: number; match: boolean; onDone: () => void }) => {
  const [data, setData] = useState<(PlayOut & { roundLabel?: string }) | null>(null);
  const [left, setLeft] = useState(0);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [result, setResult] = useState<PlayOut | null>(null);
  const answers = () => Object.entries(picks).map(([q, c]) => ({ questionId: Number(q), choice: c }));
  const submit = useMutation({
    mutationFn: () => (match ? postQuizMatchPlay({ action: "submit", competitionId: id, answers: answers() }) : postQuizPlay({ action: "submit", competitionId: id, answers: answers() })),
    onSuccess: setResult,
    onError: (e: Error) => toast.error(e.message),
  });
  useEffect(() => {
    const start = match ? postQuizMatchPlay({ action: "start", competitionId: id }) : postQuizPlay({ action: "start", competitionId: id });
    start.then((d) => { setData(d); setLeft(d.secondsLeft ?? 0); }).catch((e: Error) => { toast.error(e.message); onDone(); });
  }, [id]);
  useEffect(() => {
    if (!data || result) return;
    if (left <= 0) { if (!submit.isPending) submit.mutate(); return; }
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left, data, result]);

  if (result) {
    return (
      <Panel title={match ? "Match finished" : "Round finished"}>
        <p className={styles.title}>You scored {result.score} / {result.total}</p>
        <p className={styles.muted}>{match ? "The winner is decided when the admin closes the round: higher score wins, then the faster time." : "Results are announced when the admin closes the round."}</p>
        <BackLink onClick={onDone} tone="gold">Back to Quiz Arena</BackLink>
      </Panel>
    );
  }
  if (!data) return <Skeleton style={{ height: 200 }} />;
  return (
    <Panel title={match ? `${data.roundLabel ?? "Match"} in progress` : "Quiz in progress"}>
      <div className={styles.stack}>
        <span className={styles.timer}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
        {data.questions?.map((q, i) => (
          <div key={q.id} className={styles.q}>
            <strong>{i + 1}. {q.question}</strong>
            {q.options.map((o, oi) => (
              <Button key={oi} variant={picks[q.id] === oi ? "primary" : "outline"} className={styles.opt} onClick={() => setPicks({ ...picks, [q.id]: oi })}>{o}</Button>
            ))}
          </div>
        ))}
        <Button disabled={submit.isPending} onClick={() => submit.mutate()}>{submit.isPending ? "Submitting…" : "Submit answers"}</Button>
      </div>
    </Panel>
  );
};

const Admin = ({ c }: { c: QuizCompetition }) => {
  const refresh = useRefresh();
  const knockout = c.format === "knockout";
  const [stage, setStage] = useState<(typeof PLAY_STAGES)[number]>("state_round");
  const [lines, setLines] = useState("");
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState("10");
  const [adding, setAdding] = useState(false);
  // No limit on how many questions you can ask for: they are drafted in batches of 25, each told what is already written
  const draft = useBatchedDrafting<string>({
    batchSize: 25,
    run: async (batch, avoid) =>
      (await postAdminQuizAi({ topic, stage, count: Math.max(3, batch), avoid })).lines.split("\n").map((l) => l.trim()).filter(Boolean),
    textOf: (line) => line.split(" | ")[0],
    onItems: (items) => setLines((l) => (l.trim() ? `${l.trim()}\n${items.join("\n")}` : items.join("\n"))),
    onError: (e) => toast.error(e.message),
  });
  const lineCount = lines.split("\n").filter((l) => l.trim()).length;
  const addAll = async () => {
    setAdding(true);
    let added = 0;
    try {
      let batch: string[] = [];
      let size = 0;
      const flush = async () => {
        if (!batch.length) return;
        await postAdminQuiz({ action: "add_questions", competitionId: c.id, stage, lines: batch.join("\n") });
        added += batch.length;
        batch = [];
        size = 0;
      };
      for (const l of lines.split("\n").map((x) => x.trim()).filter(Boolean)) {
        if (size + l.length + 1 > 30000) await flush();
        batch.push(l);
        size += l.length + 1;
      }
      await flush();
      toast.success(`${added} question(s) added.`);
      setLines("");
    } catch (e) {
      toast.error(`${e instanceof Error ? e.message : "Could not add the questions"}${added ? ` (${added} were added before this)` : ""}`);
    } finally {
      setAdding(false);
      refresh();
    }
  };
  const run = useMutation({
    mutationFn: postAdminQuiz,
    onSuccess: (r) => { toast.success(r.message); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (c.stage === "completed" || c.stage === "cancelled") return knockout ? <QuizBracketAdmin c={c} /> : null;
  const stageName = (s: (typeof PLAY_STAGES)[number]) => (knockout ? (knockoutPools.find((p) => p[0] === s)?.[1] ?? s) : stageLabel[s]);
  return (
    <div className={styles.stack}>
      {knockout && <QuizBracketAdmin c={c} />}
      <p className={styles.muted}>Admin · questions added: {PLAY_STAGES.map((s) => `${knockout ? (s === "state_round" ? "Qualifying" : s === "quarter_final" ? "Early rounds" : s === "semi_final" ? "Semi-finals" : "Final") : stageLabel[s]} ${c.questionCounts[s] ?? 0}`).join(" · ")}</p>
      {knockout && <p className={styles.muted}>Each round uses one of these sets. A round with no questions of its own uses the Qualifying set.</p>}
      <div className={styles.row}>
        <Select value={stage} onValueChange={(v) => setStage(v as typeof stage)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{PLAY_STAGES.map((s) => <SelectItem key={s} value={s}>{stageName(s)}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className={styles.row}>
        <Input placeholder="Topic for AI, e.g. Nigerian history, basic maths" value={topic} onChange={(e) => setTopic(e.target.value)} />
      </div>
      <div className={styles.row}>
        <Input style={{ maxWidth: 120 }} type="number" inputMode="numeric" min={1} aria-label="How many questions" value={count} onChange={(e) => setCount(e.target.value)} />
        <Button variant="outline" disabled={draft.busy || topic.trim().length < 3 || !(Number(count) >= 1)} onClick={() => draft.start(Math.floor(Number(count)), lines.split("\n").map((l) => l.split(" | ")[0].trim()).filter(Boolean))}>
          {draft.busy ? `Drafting ${draft.done} of ${draft.total}…` : `✨ Draft ${Number(count) >= 1 ? Math.floor(Number(count)) : ""} with the Tutor Assistant`}
        </Button>
        {draft.busy && <Button variant="outline" onClick={draft.stop}>Stop</Button>}
      </div>
      <p className={styles.muted}>Any number is allowed. Large numbers are drafted in batches of 25; press Stop to keep what is drafted so far. Check every answer before adding.</p>
      <Textarea value={lines} onChange={(e) => setLines(e.target.value)} placeholder={"One per line:\nCapital of Nigeria? | Lagos | Abuja | Kano | Ibadan | 2"} rows={8} />
      <div className={styles.row}>
        <Button variant="outline" disabled={adding || draft.busy || lines.trim().length < 5} onClick={addAll}>{adding ? "Adding…" : `Add ${lineCount} question${lineCount === 1 ? "" : "s"}`}</Button>
        {!knockout && !c.roundOpen && <Button disabled={run.isPending} onClick={() => run.mutate({ action: "open_round", competitionId: c.id })}>{c.stage === "registration" ? "Close registration & open state round" : `Open ${stageLabel[c.stage]}`}</Button>}
        {!knockout && c.roundOpen && <Button disabled={run.isPending} onClick={() => run.mutate({ action: "close_round", competitionId: c.id })}>Close round & select winners</Button>}
        <Button variant="destructive" disabled={run.isPending} onClick={() => confirm("Cancel and refund everyone?") && run.mutate({ action: "cancel", competitionId: c.id })}>Cancel</Button>
      </div>
    </div>
  );
};

const CreateForm = () => {
  const refresh = useRefresh();
  const [f, setF] = useState({ title: "", fee: "500", secs: "300", seeded: true });
  const create = useMutation({
    mutationFn: () => postAdminQuiz({ action: "create", title: f.title, entryFeeNaira: Number(f.fee), secondsPerRound: Number(f.secs), seeded: f.seeded }),
    onSuccess: (r) => { toast.success(r.message); setF({ ...f, title: "" }); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Panel title="Create a competition">
      <div className={styles.stack}>
        <Input placeholder="Title, e.g. Klassroot National Quiz" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <div className={styles.row}>
          <Input type="number" placeholder="Entry fee (₦)" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} />
          <Input type="number" placeholder="Seconds per round" value={f.secs} onChange={(e) => setF({ ...f, secs: e.target.value })} />
        </div>
        <label className={styles.row}>
          <Switch checked={f.seeded} onCheckedChange={(v) => setF({ ...f, seeded: v })} />
          <span className={styles.muted}>Seed the bracket: the best qualifiers get byes and the easier draw</span>
        </label>
        <p className={styles.muted}>
          How it runs: everyone who enters plays one qualifying round. When you close enrolment and then the qualifying round, the bracket is built automatically from the confirmed participants (a preliminary stage if there are more than 128 who don't fill a bracket, otherwise byes), and every knockout round is head-to-head.
        </p>
        <Button disabled={create.isPending || f.title.trim().length < 3} onClick={() => create.mutate()}>Create</Button>
      </div>
    </Panel>
  );
};

// Only offered when nobody enrolled. The server refuses to delete anything with entries (use Cancel to refund those).
const DeleteCompetition = ({ c }: { c: QuizCompetition }) => {
  const refresh = useRefresh();
  const del = useMutation({
    mutationFn: () => postAdminQuiz({ action: "delete", competitionId: c.id }),
    onSuccess: (r) => { toast.success(r.message); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className={styles.row}>
      <Button variant="destructive" size="sm" disabled={del.isPending} onClick={() => confirm(`Delete "${c.title}" and all its questions? Nobody has enrolled, so nothing is refunded. This cannot be undone.`) && del.mutate()}>
        Delete this competition
      </Button>
      <span className={styles.muted}>No one has enrolled, so it can be deleted.</span>
    </div>
  );
};

const Card = ({ c, isAdmin, onPlay, onPlayMatch }: { c: QuizCompetition; isAdmin: boolean; onPlay: (id: number) => void; onPlayMatch: (id: number) => void }) => {
  const refresh = useRefresh();
  const knockout = c.format === "knockout";
  const join = useMutation({
    mutationFn: () => postQuizJoin({ competitionId: c.id }),
    onSuccess: () => {
      toast.success("You're in! Good luck.");
      refresh();
      settleInvites();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const canPlay = c.roundOpen && c.mine?.active && c.stage !== "knockout" && !c.mine.played.includes(c.stage);
  return (
    <div id={`quiz-${c.id}`} className={styles.card}>
      <div className={styles.head}>
        <div>
          <h3 className={styles.title}>{c.title}</h3>
          {c.sponsored && c.sponsorName && (
            <p className={styles.muted} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              {c.sponsorLogoUrl && <img src={c.sponsorLogoUrl} alt="" width={28} height={28} style={{ objectFit: "cover", borderRadius: 6, border: "1px solid var(--border)", background: "#fff" }} />}
              <span>Sponsored by <b>{c.sponsorName}</b></span>
            </p>
          )}
          <p className={styles.muted}>
            {c.sponsored ? "Free entry" : `Entry ${formatNaira(c.entryFeeKobo)}`} · {c.enrolmentClosed && c.confirmedCount !== null ? `${c.confirmedCount} confirmed` : `${c.entryCount} entered`} · pool {formatNaira(c.poolKobo)}
          </p>
        </div>
        <Badge variant={c.stage === "completed" ? "success" : "outline"}>{labelOf(c)}{c.roundOpen ? " · LIVE" : ""}</Badge>
      </div>
      <div className={styles.prizes}>
        <span className={styles.prize}>1st<b>{formatNaira(c.firstKobo)}</b></span>
        <span className={styles.prize}>2nd<b>{formatNaira(c.secondKobo)}</b></span>
        <span className={styles.prize}>3rd<b>{formatNaira(c.thirdKobo)}</b></span>
      </div>
      <p className={styles.muted}>
        {c.sponsored
          ? `Free for students. The prizes are paid by ${c.sponsorName ?? "the sponsor"} (50/25/10, and 15% shared by 4th–10th).`
          : "Prizes grow as more students enter. 60% of fees go to winners (50/25/10, and 15% shared by 4th–10th)."}
      </p>
      {!isAdmin && c.stage === "registration" && !c.mine && (
        <Button disabled={join.isPending} onClick={() => join.mutate()}>{c.sponsored ? "Join free" : `Pay ${formatNaira(c.entryFeeKobo)} & join`}</Button>
      )}
      {!isAdmin && c.stage === "registration" && <InviteShare kind="quiz" id={c.id} title={c.title} free={c.entryFeeKobo <= 0 || !!c.sponsored} />}
      {c.mine && !knockout && (
        <p className={styles.muted}>
          {c.mine.prizeKobo > 0 ? `🏆 You finished ${c.mine.finalPosition} and won ${formatNaira(c.mine.prizeKobo)}!` : c.mine.active ? (c.mine.groupNo ? `You're in Group ${c.mine.groupNo}.` : "You're in. Groups are drawn at random when the first round opens.") : `Eliminated${c.mine.finalPosition ? ` · position ${c.mine.finalPosition}` : ""}.`}
        </p>
      )}
      {c.mine && knockout && c.mine.prizeKobo > 0 && <p className={styles.title}>🏆 You finished {c.mine.finalPosition} and won {formatNaira(c.mine.prizeKobo)}!</p>}
      {c.mine && knockout && !isAdmin && <QuizMyBracket c={c} onPlayMatch={onPlayMatch} />}
      {canPlay && <Button onClick={() => onPlay(c.id)}><Trophy size={16} /> Play {labelOf(c)}</Button>}
      {c.winners.length > 0 && (
        <div className={styles.stack}>
          {c.winners.map((w) => (
            <div key={w.position} className={styles.win}>
              <span><span className={styles.pos}>#{w.position}</span> {w.name}{w.state ? ` · ${w.state}` : ""}</span>
              <strong>{w.prizeKobo > 0 ? formatNaira(w.prizeKobo) : "—"}</strong>
            </div>
          ))}
        </div>
      )}
      {c.stage !== "registration" && (!knockout || c.stage === "state_round") && (isAdmin || (c.mine?.played.length ?? 0) > 0) && <Standings id={c.id} />}
      {isAdmin && <Admin c={c} />}
      {isAdmin && c.stage !== "completed" && c.stage !== "cancelled" && <QuizAdminTools c={c} />}
      {isAdmin && c.entryCount === 0 && <DeleteCompetition c={c} />}
    </div>
  );
};

export const QuizArena = () => {
  const { data: me } = useMe();
  // No timer: the list refreshes when you come back to the tab or tap Refresh (a timer kept the database awake all day)
  const list = useQuery({ queryKey: ["quiz", "list"], queryFn: getQuizList });
  const refresh = useRefresh();
  const [playing, setPlaying] = useState<{ id: number; match: boolean } | null>(null);
  if (playing) return <div className={styles.wrap}><Play id={playing.id} match={playing.match} onDone={() => { setPlaying(null); refresh(); }} /></div>;
  if (!list.data) return <Skeleton style={{ height: 220 }} />;
  const isAdmin = me?.role === "admin";
  return (
    <div className={styles.wrap}>
      <QuizBanner open={list.data.competitions.find((c) => c.stage === "registration")} joined={list.data.competitions.some((c) => c.stage === "registration" && c.mine)} />
      <div className={styles.row}>
        <Button size="sm" variant="outline" disabled={list.isFetching} onClick={refresh}><RefreshCw size={14} /> {list.isFetching ? "Refreshing…" : "Refresh"}</Button>
      </div>
      {isAdmin && <CreateForm />}
      {isAdmin ? <SponsorAdmin /> : <SponsorPanel />}
      {list.data.competitions.length === 0 && <Panel><p className={styles.muted}>No competitions yet. Check back soon!</p></Panel>}
      {list.data.competitions.map((c) => <Card key={c.id} c={c} isAdmin={isAdmin} onPlay={(id) => setPlaying({ id, match: false })} onPlayMatch={(id) => setPlaying({ id, match: true })} />)}
    </div>
  );
};
