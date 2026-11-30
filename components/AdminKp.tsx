import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { formatNaira } from "../helpers/formatNaira";
import { getAdminKp } from "../endpoints/admin/kp_GET.schema";
import { postAdminKpPool } from "../endpoints/admin/kp_pool_POST.schema";
import { postAdminKpRate } from "../endpoints/admin/kp_rate_POST.schema";
import styles from "./AdminKp.module.css";

const n = (x: number) => x.toLocaleString("en-NG");

// Admin: Klassroot Points health and the daily pool control.
export const AdminKp = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "kp"], queryFn: getAdminKp });
  const [pool, setPool] = useState("");
  const save = useMutation({
    mutationFn: postAdminKpPool,
    onSuccess: () => {
      toast.success("Daily pool saved. It applies to days not yet settled.");
      setPool("");
      qc.invalidateQueries({ queryKey: ["admin", "kp"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [rate, setRate] = useState("");
  const saveRate = useMutation({
    mutationFn: postAdminKpRate,
    onSuccess: () => {
      toast.success("Dollar rate saved.");
      setRate("");
      qc.invalidateQueries({ queryKey: ["admin", "kp"] });
      qc.invalidateQueries({ queryKey: ["kp"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 200 }} />;
  const d = q.data;
  return (
    <div className={styles.wrap}>
      <div className={styles.stats}>
        <div className={styles.stat}><span className={styles.muted}>Season</span><b>{d.season} · day {d.dayOfSeason}</b></div>
        <div className={styles.stat}><span className={styles.muted}>Today&apos;s pool</span><b>{n(d.todayPool)} KP</b></div>
        <div className={styles.stat}><span className={styles.muted}>Issued / cap</span><b>{n(d.issued)} / {n(d.cap)}</b></div>
        <div className={styles.stat}><span className={styles.muted}>Holders · in circulation</span><b>{n(d.holders)} · {n(d.inCirculation)}</b></div>
      </div>
      <Panel title="Fee income given as point discounts" description="What Klassroot has given up by letting members pay part of the class fee with points (at most 20% of any fee).">
        <div className={styles.stats}>
          <div className={styles.stat}><span className={styles.muted}>Today</span><b>{formatNaira(d.discounts.todayKobo)}</b></div>
          <div className={styles.stat}><span className={styles.muted}>This month</span><b>{formatNaira(d.discounts.monthKobo)}</b></div>
          <div className={styles.stat}><span className={styles.muted}>All time</span><b>{formatNaira(d.discounts.allKobo)}</b></div>
          <div className={styles.stat}><span className={styles.muted}>Paid classes using points</span><b>{n(d.discounts.classesAll)} of {n(d.discounts.classesAllPaid)}</b></div>
        </div>
      </Panel>
      <Panel title="Daily pool" description={`Season 1 pool is ${n(d.basePool)} KP a day and halves every season. Started ${d.launchDay}.`}>
        <div className={styles.row}>
          <div className={styles.grow}>
            <Input type="number" inputMode="numeric" placeholder="New season-1 daily pool, e.g. 100000" value={pool} onChange={(e) => setPool(e.target.value)} />
          </div>
          <Button
            disabled={save.isPending}
            onClick={() => {
              const v = Math.floor(Number(pool));
              if (!Number.isFinite(v) || v < 0) return toast.error("Enter a number of points");
              save.mutate({ dailyPool: v });
            }}
          >
            Save
          </Button>
        </div>
        <p className={styles.muted}>100 KP = ₦1 off Klassroot&apos;s fee, so a pool of 400,000 KP a day is at most ₦4,000 of fee discount a day if every point were spent.</p>
      </Panel>
      <Panel title="Dollar rate" description={`Points are shown to members in dollars at ₦${n(d.ngnPerUsd)} to $1. This is for display only.`}>
        <div className={styles.row}>
          <div className={styles.grow}>
            <Input type="number" inputMode="decimal" placeholder="Naira per US dollar, e.g. 1550" value={rate} onChange={(e) => setRate(e.target.value)} />
          </div>
          <Button
            disabled={saveRate.isPending}
            onClick={() => {
              const v = Number(rate);
              if (!Number.isFinite(v) || v < 100) return toast.error("Enter the naira price of one dollar");
              saveRate.mutate({ ngnPerUsd: v });
            }}
          >
            Save
          </Button>
        </div>
      </Panel>
      <Panel title="Recent days">
        {d.days.length === 0 ? (
          <p className={styles.muted}>No day has been settled yet. The first one is settled tomorrow.</p>
        ) : (
          <ul className={styles.list}>
            {d.days.map((x) => (
              <li key={x.day} className={styles.day}>
                <span>{x.day}</span>
                <span>
                  {x.noSale
                    ? `no paid sale: no points issued, ${x.participants} members built credibility`
                    : `pool ${n(x.pool)} · issued ${n(x.issued)} · ${x.participants} members`}
                  {x.expired > 0 ? ` · ${n(x.expired)} expired` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};
