import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Crown, History, Lock, Play } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Panel } from "./Panel";
import { PqRunner } from "./PqRunner";
import { ExamCards, EXAMS } from "./ExamCards";
import { Skeleton } from "./Skeleton";
import { useMe } from "../helpers/useMe";
import { formatNaira } from "../helpers/formatNaira";
import {
  ENGLISH,
  MIN_QUESTIONS_FOR_ATTEMPT,
  MOCK_CONFIG,
  PRACTICE_COUNTS,
  bodyLabel,
  checkMockSubjects,
  mockPlan,
  planLabel,
  practiceMinutes,
  type PqBody,
  type PqMode,
} from "../helpers/pastQuestions";
import { getPqOverview, type OutputType as Overview } from "../endpoints/pq/overview_GET.schema";
import { postPqSubscribe } from "../endpoints/pq/subscribe_POST.schema";
import { postPqStart } from "../endpoints/pq/start_POST.schema";
import styles from "./PastQuestions.module.css";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" });

const usePqBuy = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: postPqSubscribe,
    onSuccess: () => {
      toast.success("You're subscribed. Good luck with the practice!");
      qc.invalidateQueries({ queryKey: ["pq"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["wallet"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
};

// The subscription buttons with their amounts (one subscription opens every exam). Shown under each exam card.
const PlanButtons = ({ data, buy }: { data: Overview; buy: ReturnType<typeof usePqBuy> }) => {
  const { data: me } = useMe();
  const balance = me?.balanceKobo ?? 0;
  if (data.isAdmin) return null;
  return (
    <div className={styles.plansUnder}>
      {data.prices.map((p) => (
        <div key={p.months} className={styles.planMini}>
          <span className={styles.strong}>{planLabel(p.months)}</span>
          <span className={styles.price}>{formatNaira(p.priceKobo)}</span>
          <Button
            size="sm"
            variant={data.subscribed ? "outline" : "primary"}
            disabled={buy.isPending || balance < p.priceKobo}
            onClick={() => window.confirm(`Pay ${formatNaira(p.priceKobo)} for ${planLabel(p.months)} of Past Questions? It opens WAEC, NECO, JAMB and Post-UTME.`) && buy.mutate({ months: p.months })}
          >
            {buy.isPending ? "Paying…" : data.subscribed ? "Add time" : "Subscribe"}
          </Button>
          {balance < p.priceKobo && <span className={styles.muted}>Add funds in Wallet first</span>}
        </div>
      ))}
    </div>
  );
};

const Plans = ({ data }: { data: Overview }) => {
  const { data: me } = useMe();
  const balance = me?.balanceKobo ?? 0;
  return (
    <Panel title={data.subscribed ? "Your subscription" : "Subscribe to practise"} icon={Crown} tone="gold" description={<b>WAEC, NECO, JAMB and Post-UTME practice and mock exams.</b>}>
      <div className={styles.col}>
        {data.subscribed && data.expiresAt ? (
          <p className={`${styles.muted} ${styles.bold}`}>{data.isAdmin ? "Admin accounts always have access." : `Active until ${day(data.expiresAt)}. Buying again adds time on top of what is left.`}</p>
        ) : (
          <p className={`${styles.muted} ${styles.bold}`}>
            WAEC, NECO, JAMB and Post-UTME practice with timed CBT mock exams, scoring, and the reason behind every answer. Pay from your wallet balance (now {formatNaira(balance)}).
            Your old results stay available even after a plan ends. One subscription opens all four exams.
          </p>
        )}
      </div>
    </Panel>
  );
};

const Start = ({ data, body, onOpen }: { data: Overview; body: PqBody; onOpen: (id: number) => void }) => {
  const qc = useQueryClient();
  const [mode, setMode] = useState<PqMode>("practice");
  const [picked, setPicked] = useState<string[]>([]);
  const [year, setYear] = useState<number | null>(null);
  const [count, setCount] = useState<number>(20);
  const [timed, setTimed] = useState(false);

  const cat = data.catalog.find((c) => c.body === body);
  const subjects = cat?.subjects ?? [];
  const cfg = MOCK_CONFIG[body];
  // a mock exam for JAMB always has English
  const chosen = useMemo(() => (mode === "mock" && cfg.englishRequired && !picked.includes(ENGLISH) ? [ENGLISH, ...picked] : picked), [mode, cfg.englishRequired, picked]);
  const maxPick = mode === "mock" ? cfg.maxSubjects : 4;
  const years = useMemo(() => {
    const set = new Set<number>();
    subjects.filter((s) => chosen.includes(s.subject)).forEach((s) => s.years.forEach((y) => set.add(y)));
    return [...set].sort((a, b) => b - a);
  }, [subjects, chosen]);

  const mockError = mode === "mock" ? checkMockSubjects(body, chosen) : chosen.length < 1 ? "Choose a subject." : null;
  const plan = mockPlan(body, chosen.length);

  const start = useMutation({
    mutationFn: postPqStart,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["pq"] });
      onOpen(r.attemptId);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (s: string) => {
    setYear(null);
    setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : p.length >= maxPick ? p : [...p, s]));
  };

  return (
    <Panel title={`Start a ${bodyLabel(body)} practice or mock exam`} icon={Play} tone="green">
      <div className={styles.col}>
        <div className={styles.field}>
          <span className={styles.label}>Type</span>
          <div className={styles.chips}>
            <Button size="sm" variant={mode === "practice" ? "primary" : "outline"} onClick={() => setMode("practice")}>Practice</Button>
            <Button size="sm" variant={mode === "mock" ? "primary" : "outline"} onClick={() => { setMode("mock"); setPicked((p) => p.slice(0, MOCK_CONFIG[body].maxSubjects)); }}>Full mock exam</Button>
          </div>
          <p className={styles.muted}>
            {mode === "mock"
              ? `${cfg.perSubject} questions per subject, always timed, like the real CBT.${cfg.englishRequired ? ` ${ENGLISH} is always included.` : ""}`
              : "Pick how many questions you want, with or without a timer."}
          </p>
        </div>

        <div className={styles.field}>
          <span className={styles.label}>Subject{maxPick > 1 ? `s (up to ${maxPick})` : ""}</span>
          {subjects.length === 0 ? (
            <p className={styles.muted}>No {bodyLabel(body)} questions have been added yet. Please check back soon.</p>
          ) : (
            <div className={styles.chips}>
              {subjects.map((s) => {
                const on = chosen.includes(s.subject);
                const locked = mode === "mock" && cfg.englishRequired && s.subject === ENGLISH;
                return (
                  <Button
                    key={s.subject}
                    size="sm"
                    variant={on ? "primary" : "outline"}
                    disabled={s.count < MIN_QUESTIONS_FOR_ATTEMPT || locked || (!on && chosen.length >= maxPick)}
                    onClick={() => toggle(s.subject)}
                  >
                    {s.subject} ({s.count})
                  </Button>
                );
              })}
            </div>
          )}
        </div>

        {years.length > 0 && (
          <div className={styles.field}>
            <span className={styles.label}>Year (optional)</span>
            <div className={styles.chips}>
              <Button size="sm" variant={year === null ? "primary" : "outline"} onClick={() => setYear(null)}>Any year</Button>
              {years.map((y) => (
                <Button key={y} size="sm" variant={year === y ? "primary" : "outline"} onClick={() => setYear(y)}>{y}</Button>
              ))}
            </div>
          </div>
        )}

        {mode === "practice" ? (
          <div className={styles.field}>
            <span className={styles.label}>Questions</span>
            <div className={styles.chips}>
              {PRACTICE_COUNTS.map((c) => (
                <Button key={c} size="sm" variant={count === c ? "primary" : "outline"} onClick={() => setCount(c)}>{c}</Button>
              ))}
              <Button size="sm" variant={timed ? "primary" : "outline"} onClick={() => setTimed(!timed)}>
                {timed ? `Timer on (${practiceMinutes(count)} min)` : "Timer off"}
              </Button>
            </div>
          </div>
        ) : (
          chosen.length > 0 && <p className={styles.muted}>{plan.total} questions in {plan.minutes} minutes.</p>
        )}

        {mockError && chosen.length > 0 && <p className={styles.muted}>{mockError}</p>}
        <div>
          <Button
            disabled={start.isPending || !!mockError || chosen.length === 0}
            onClick={() => start.mutate({ body, mode, subjects: chosen, year: year ?? undefined, count, timed: mode === "mock" ? true : timed })}
          >
            <Play size={16} /> {start.isPending ? "Starting…" : mode === "mock" ? "Start mock exam" : "Start practice"}
          </Button>
        </div>
      </div>
    </Panel>
  );
};

// Students: Past Questions and Mock Exams. Needs a subscription to start or continue an attempt.
export const PastQuestions = () => {
  const [openId, setOpenId] = useState<number | null>(null);
  const [exam, setExam] = useState<PqBody | null>(null);
  const buy = usePqBuy(); // hooks stay above the early returns below
  const q = useQuery({ queryKey: ["pq", "overview"], queryFn: getPqOverview, staleTime: 15 * 1000 });
  const d = q.data;

  if (openId !== null) return <PqRunner id={openId} onClose={() => setOpenId(null)} />;
  if (!d) return <Skeleton style={{ height: 200 }} />;

  const info = EXAMS.find((e) => e.key === exam);
  const attempts = exam ? d.attempts.filter((a) => a.body === exam) : d.attempts;

  return (
    <div className={styles.col}>
      {exam && d.subscribed ? (
        <>
          <div>
            <Button variant="outline" size="sm" onClick={() => setExam(null)}><ArrowLeft size={16} /> All exams</Button>
          </div>
          <h2 className={styles.examTitle}>{info?.short} <span className={styles.examFull}>{info?.full}</span></h2>
          <Start key={exam} data={d} body={exam} onOpen={setOpenId} />
        </>
      ) : (
        <>
          <Plans data={d} />
          <h2 className={styles.examTitle}>Choose your exam</h2>
          <ExamCards data={d} locked={!d.subscribed} onPick={setExam} under={d.subscribed ? undefined : <PlanButtons data={d} buy={buy} />} />
          {!d.subscribed && (
            <p className={styles.muted}><Lock size={14} /> Subscribe above to unlock timed CBT mock exams, practice by subject and year, instant scoring, and the reason behind each answer.</p>
          )}
        </>
      )}
      <Panel title={exam ? `Your ${info?.short} attempts` : "Your attempts"} icon={History} tone="brand">
        {attempts.length === 0 ? (
          <p className={styles.muted}>Nothing yet. Your results will show here.</p>
        ) : (
          <ul className={styles.list}>
            {attempts.map((a) => (
              <li key={a.id} className={styles.item}>
                <div>
                  <div className={styles.strong}>{bodyLabel(a.body)} · {a.mode === "mock" ? "Mock" : "Practice"}</div>
                  <div className={styles.muted}>{a.subjects.join(", ")} · {day(a.startedAt)}</div>
                </div>
                <div className={styles.row}>
                  {a.submittedAt ? <Badge variant="secondary">{a.correct}/{a.total}</Badge> : <Badge variant="warning">In progress</Badge>}
                  <Button size="sm" variant="outline" disabled={!a.submittedAt && !d.subscribed} onClick={() => setOpenId(a.id)}>{a.submittedAt ? "Review" : "Continue"}</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};
