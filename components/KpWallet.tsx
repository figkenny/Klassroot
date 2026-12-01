import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Coins, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { CredibilityCard } from "./CredibilityCard";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { formatNaira } from "../helpers/formatNaira";
import { KP_KOBO_PER_KP, KP_LOCK_PERIODS, KP_MIN_LOCK, formatUsd, kpToUsd as kpToUsdAt } from "../helpers/kpRules";
import { getKpSummary } from "../endpoints/kp/summary_GET.schema";
import { postKpLock } from "../endpoints/kp/lock_POST.schema";
import styles from "./KpWallet.module.css";

const KIND_LABEL: Record<string, string> = {
  earn: "Proof of Learning",
  lock_bonus: "Lock bonus",
  expire: "Expired (new season)",
  spend: "Spent",
};
const n = (x: number) => x.toLocaleString("en-NG");
const when = (iso: string) => new Date(iso).toLocaleString([], { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Klassroot Points: earned by learning and teaching, locked for a bonus, and spent on Klassroot's own fee for classes.
export const KpWallet = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["kp", "summary"], queryFn: getKpSummary, staleTime: 0, refetchOnWindowFocus: true, refetchOnMount: "always" });
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState<number>(KP_LOCK_PERIODS[1].days);

  const lock = useMutation({
    mutationFn: postKpLock,
    onSuccess: () => {
      toast.success("Locked. You'll share in the daily lock bonus.");
      setAmount("");
      qc.invalidateQueries({ queryKey: ["kp"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 200 }} />;
  const d = q.data;
  const kpToUsd = (kp: number) => kpToUsdAt(kp, d.ngnPerUsd);
  const pct = Math.round((d.season.dayOfSeason / d.season.length) * 100);

  return (
    <div className={styles.wrap}>
      <div className={styles.hero}>
        <span>Your Klassroot Points</span>
        <b>{n(d.balance)} KP · ≈ {formatUsd(kpToUsd(d.balance))}</b>
        <div className={styles.heroRow}>
          <span>Free: {n(d.available)} (≈ {formatUsd(kpToUsd(d.available))})</span>
          <span>Locked: {n(d.locked)} (≈ {formatUsd(kpToUsd(d.locked))})</span>
          <span>Worth up to {formatNaira(Math.floor(d.available * KP_KOBO_PER_KP))} (≈ {formatUsd(kpToUsd(d.available))}) off class fees</span>
        </div>
      </div>

      <div className={styles.stats}>
        <div className={styles.stat}>
          <span className={styles.muted}>Your activity today</span>
          <b>{n(d.today.myScore)} points</b>
          <span className={styles.muted}>of {n(d.today.totalScore)} earned by everyone</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.muted}>Estimated for today</span>
          <b>~{n(d.today.estimatedKp)} KP (≈ {formatUsd(kpToUsd(d.today.estimatedKp))})</b>
          <span className={styles.muted}>paid tomorrow; it moves as others learn</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.muted}>Season {d.season.number}</span>
          <b>Day {d.season.dayOfSeason} of {d.season.length}</b>
          <div className={styles.bar}><div className={styles.fill} style={{ width: `${pct}%` }} /></div>
        </div>
      </div>

      <Panel title="How to earn" icon={Coins} description="Every day, a fixed pool of points is shared by everyone in proportion to what they did.">
        <div className={styles.notice}>
          Finish lessons, pass lesson quizzes, class assessments, past-question practice and course exams, or post lessons to your class as a tutor. The more you do
          compared with everyone else, the bigger your share. Today&apos;s pool is {n(d.season.dailyPool)} KP, and it halves every {d.season.length} days
          (next season: {n(d.season.nextDailyPool)} KP a day), so points get scarcer over time. {n(d.supply.issued)} of {n(d.supply.cap)} KP have been issued.
        </div>
      </Panel>

      <CredibilityCard score={d.credibility.score} level={d.credibility.level} next={d.credibility.next} hasSale={d.today.hasSale} />

      <Panel title="Use your points" description="Points pay part of Klassroot's own fee when you join a class. The tutor still gets their full share.">
        <p className={styles.muted}>
          When you join a paid class, your free points are applied automatically to cut the fee (100 KP = ₦1, up to 20% of the fee) and you confirm before paying. Dollar amounts are shown at about ₦{n(d.ngnPerUsd)} to $1, for information only. Points have no cash value
          and cannot be withdrawn or sold. Each new season, 10% of unused free points expire and go back into the pool.
        </p>
      </Panel>

      <Panel title="Lock points for a bonus" icon={Lock} description="A tenth of every day's pool is shared by people who lock points. Longer locks count for more.">
        <div className={styles.lockForm}>
          <div className={styles.chips}>
            {KP_LOCK_PERIODS.map((p) => (
              <button key={p.days} type="button" className={`${styles.chip} ${days === p.days ? styles.chipOn : ""}`} onClick={() => setDays(p.days)}>
                {p.days === 1 ? "24 hours" : `${p.days} days`} · x{p.multiplier}
              </button>
            ))}
          </div>
          <Input type="number" inputMode="numeric" placeholder={`Amount (at least ${n(KP_MIN_LOCK)} KP)`} value={amount} onChange={(e) => setAmount(e.target.value)} />
          <div>
            <Button
              disabled={lock.isPending}
              onClick={() => {
                const a = Math.floor(Number(amount));
                if (!Number.isFinite(a) || a < KP_MIN_LOCK) return toast.error(`Lock at least ${n(KP_MIN_LOCK)} KP`);
                lock.mutate({ amount: a, days });
              }}
            >
              {lock.isPending ? "Locking…" : "Lock points"}
            </Button>
          </div>
          <span className={styles.muted}>The bonus is a share of a fixed pool, not a promised percentage. Locked points can&apos;t be spent until the lock ends.</span>
          {d.locks.length > 0 && (
            <ul className={styles.list}>
              {d.locks.map((l) => (
                <li key={l.id} className={styles.row}>
                  <span>{n(l.amount)} KP · {l.periodDays} day{l.periodDays === 1 ? "" : "s"}</span>
                  <span className={styles.muted}>unlocks {when(l.unlockAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>

      <Panel title="History">
        {d.recent.length === 0 ? (
          <p className={styles.muted}>Nothing yet. Points for each day are added the next morning.</p>
        ) : (
          <ul className={styles.list}>
            {d.recent.map((e) => (
              <li key={e.id} className={styles.row}>
                <div className={styles.grow}>
                  <strong>{KIND_LABEL[e.kind] ?? e.kind}</strong>
                  <div className={styles.muted}>{e.note ?? ""} {e.day ? `· ${e.day}` : when(e.createdAt)}</div>
                </div>
                <span className={e.amount >= 0 ? styles.plus : styles.minus}>
                  {e.amount >= 0 ? "+" : ""}{n(e.amount)}
                  <div className={styles.muted}>≈ {formatUsd(kpToUsd(Math.abs(e.amount)))}</div>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};
