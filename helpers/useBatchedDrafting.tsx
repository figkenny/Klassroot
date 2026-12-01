import { useRef, useState } from "react";

// Drafts as many items as the admin asks for by asking the assistant in small batches, one after another. There is no
// upper limit on the total: it keeps going until the target is reached, the admin presses Stop, or the assistant has
// nothing new to add. Each batch is told what has already been written, so the list doesn't repeat itself.
export function useBatchedDrafting<T>(opts: {
  batchSize: number;
  run: (batch: number, avoid: string[]) => Promise<T[]>;
  textOf: (item: T) => string;
  onItems: (items: T[]) => void;
  onError: (e: Error) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const stopRef = useRef(false);

  const start = async (target: number, alreadyWritten: string[] = []) => {
    if (busy || !Number.isFinite(target) || target < 1) return;
    stopRef.current = false;
    setBusy(true);
    setDone(0);
    setTotal(Math.floor(target));
    const avoid = alreadyWritten.map((a) => a.slice(0, 200));
    let made = 0;
    let emptyStreak = 0;
    try {
      while (made < Math.floor(target) && !stopRef.current) {
        const want = Math.min(opts.batchSize, Math.floor(target) - made);
        let items: T[];
        try {
          items = (await opts.run(want, avoid.slice(-60))).slice(0, want);
        } catch (e) {
          opts.onError(e instanceof Error ? e : new Error("Something went wrong"));
          break;
        }
        if (items.length === 0) {
          emptyStreak += 1;
          if (emptyStreak >= 2) break;
          continue;
        }
        emptyStreak = 0;
        made += items.length;
        setDone(made);
        opts.onItems(items);
        avoid.push(...items.map((i) => opts.textOf(i).slice(0, 200)));
      }
    } finally {
      setBusy(false);
    }
    return made;
  };
  const stop = () => {
    stopRef.current = true;
  };
  return { busy, done, total, start, stop };
}