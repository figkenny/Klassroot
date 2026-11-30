import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, Download, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Checkbox } from "./Checkbox";
import { Skeleton } from "./Skeleton";
import { downloadCsv, toCsv } from "../helpers/csvExport";
import { formatNaira } from "../helpers/formatNaira";
import { getFinanceQueue, type FinanceWithdrawal } from "../endpoints/finance/queue_GET.schema";
import { postFinancePay } from "../endpoints/finance/pay_POST.schema";
import styles from "./Finance.module.css";

type Filter = "all" | "bank" | "other";

const methodLabel = (w: FinanceWithdrawal) => (w.method === "bank" ? "Bank transfer" : w.method === "paypal" ? "PayPal" : "USDT");

// Every pending withdrawal in one list: filter, tick the ones you are paying, export them as a CSV for a bulk
// transfer, then mark them paid together. Only the Head of Finance (or an admin) can pay or reject.
export const FinanceQueue = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["finance", "queue"], queryFn: getFinanceQueue, refetchOnWindowFocus: true });
  const [filter, setFilter] = useState<Filter>("all");
  const [picked, setPicked] = useState<Set<number>>(new Set());

  const visible = useMemo(
    () => (q.data?.items ?? []).filter((w) => (filter === "all" ? true : filter === "bank" ? w.method === "bank" : w.method !== "bank")),
    [q.data, filter]
  );
  const chosen = visible.filter((w) => picked.has(w.id));
  const allTicked = visible.length > 0 && chosen.length === visible.length;
  const chosenKobo = chosen.reduce((s, w) => s + w.amountKobo, 0);

  const pay = useMutation({
    mutationFn: postFinancePay,
    onSuccess: (r, v) => {
      toast.success(
        `${r.done} withdrawal${r.done === 1 ? "" : "s"} ${v.approve ? "marked as paid" : "rejected and refunded"}${r.skipped ? `, ${r.skipped} had already been handled` : ""}`
      );
      setPicked(new Set());
      qc.invalidateQueries({ queryKey: ["finance"] });
      qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Exports the ticked rows, or everything in the current filter when nothing is ticked.
  const exportCsv = () => {
    const rows = chosen.length > 0 ? chosen : visible;
    if (rows.length === 0) return toast.error("There is nothing to export");
    const csv = toCsv(
      ["Reference", "Member", "Email", "Method", "Bank / destination", "Account number / address", "Account name", "Amount (NGN)", "USD to send", "Requested"],
      rows.map((w) => [
        `KR-WD-${w.id}`,
        w.userName,
        w.userEmail,
        methodLabel(w),
        w.bankName,
        w.accountNumber,
        w.accountName,
        (w.amountKobo / 100).toFixed(2),
        w.payoutUsd === null ? "" : w.payoutUsd.toFixed(2),
        new Date(w.createdAt).toISOString().slice(0, 16).replace("T", " "),
      ])
    );
    downloadCsv(`klassroot-withdrawals-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    toast.success(`Exported ${rows.length} withdrawal${rows.length === 1 ? "" : "s"}`);
  };

  // Paystack bulk transfer files: bank transfers only, at most 100 rows per file (Paystack's limit), amounts in naira.
  const exportPaystack = () => {
    const pool = chosen.length > 0 ? chosen : visible;
    const banks = pool.filter((w) => w.method === "bank");
    const ready = banks.filter((w) => w.bankCode);
    if (ready.length === 0) return toast.error("No bank transfers with a known bank code to export");
    const day = new Date().toISOString().slice(0, 10);
    const header = ["Transfer Amount", "Transfer Note (Optional)", "Transfer Reference (Optional)", "Recipient Code", "Bank Code or Slug", "Account Number", "Account Name (Optional)", "Email Address (Optional)"];
    const files: FinanceWithdrawal[][] = [];
    for (let i = 0; i < ready.length; i += 100) files.push(ready.slice(i, i + 100));
    files.forEach((part, n) => {
      const csv = toCsv(
        header,
        part.map((w) => [(w.amountKobo / 100).toFixed(2), "Klassroot withdrawal", `KR-WD-${w.id}`, "", w.bankCode ?? "", w.accountNumber, w.accountName, w.userEmail])
      );
      // browsers allow a few downloads in a row, so stagger them
      setTimeout(() => downloadCsv(`paystack-bulk-transfer-${day}${files.length > 1 ? `-part${n + 1}` : ""}.csv`, csv), n * 600);
    });
    const left = banks.length - ready.length;
    toast.success(
      `Exported ${ready.length} bank transfer${ready.length === 1 ? "" : "s"} in ${files.length} file${files.length === 1 ? "" : "s"}` +
        (left > 0 ? `. ${left} had no bank code saved, pay those by hand.` : "")
    );
  };

  if (!q.data) return q.error ? <p className={styles.muted}>{(q.error as Error).message}</p> : <Skeleton style={{ height: 160 }} />;
  const { canPay } = q.data;

  return (
    <div className={styles.wrap}>
      <div className={styles.summary}>
        <div><span className={styles.muted}>Waiting for payment</span><strong>{q.data.items.length}</strong></div>
        <div><span className={styles.muted}>Total to pay</span><strong>{formatNaira(q.data.totalKobo)}</strong></div>
        <div><span className={styles.muted}>Selected</span><strong>{chosen.length} · {formatNaira(chosenKobo)}</strong></div>
      </div>

      <div className={styles.bar}>
        {(["all", "bank", "other"] as const).map((f) => (
          <Button key={f} size="sm" variant={filter === f ? "primary" : "outline"} onClick={() => { setFilter(f); setPicked(new Set()); }}>
            {f === "all" ? "All" : f === "bank" ? "Bank transfers" : "PayPal / USDT"}
          </Button>
        ))}
        <Button size="sm" variant="outline" onClick={exportCsv} disabled={visible.length === 0}>
          <Download size={14} /> Export {chosen.length > 0 ? `${chosen.length} selected` : "list"} (CSV)
        </Button>
        <Button size="sm" onClick={exportPaystack} disabled={visible.length === 0}>
          <Download size={14} /> Paystack bulk transfer file
        </Button>
      </div>
      <p className={styles.muted}>
        The Paystack file holds bank transfers only (up to 100 per file). Upload it on Paystack under Transfers, Bulk Transfers,
        check the review table, then send. Open it in a text editor or import it as text if you edit it: Excel drops the leading 0
        of account numbers when you re-save.
      </p>

      {canPay ? (
        <div className={styles.bar}>
          <Button
            size="sm"
            disabled={pay.isPending || chosen.length === 0}
            onClick={() =>
              window.confirm(`Mark ${chosen.length} withdrawal(s) totalling ${formatNaira(chosenKobo)} as PAID?\n\nOnly do this after the money has been sent. Members are told right away.`) &&
              pay.mutate({ ids: chosen.map((w) => w.id), approve: true })
            }
          >
            <CheckCheck size={14} /> Mark {chosen.length || ""} as paid
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={pay.isPending || chosen.length === 0}
            onClick={() =>
              window.confirm(`Reject ${chosen.length} withdrawal(s) and return ${formatNaira(chosenKobo)} to the members' balances?`) &&
              pay.mutate({ ids: chosen.map((w) => w.id), approve: false })
            }
          >
            <XCircle size={14} /> Reject and refund
          </Button>
        </div>
      ) : (
        <p className={styles.muted}>You can view and export withdrawals. Only the Head of Finance can mark them as paid.</p>
      )}

      {visible.length === 0 ? (
        <p className={styles.muted}>No pending withdrawals here.</p>
      ) : (
        <>
          <label className={styles.selectAll}>
            <Checkbox checked={allTicked} onChange={() => setPicked(allTicked ? new Set() : new Set(visible.map((w) => w.id)))} />
            <span>Select all {visible.length}</span>
          </label>
          <ul className={styles.list}>
            {visible.map((w) => (
              <li key={w.id} className={styles.row}>
                <Checkbox checked={picked.has(w.id)} onChange={() => toggle(w.id)} aria-label={`Select ${w.userName}`} />
                <div className={styles.rowBody}>
                  <div className={styles.rowTop}>
                    <strong>{w.userName}</strong>
                    <Badge variant="warning">{formatNaira(w.amountKobo)}</Badge>
                  </div>
                  <span className={styles.muted}>{w.userEmail} · KR-WD-{w.id} · {new Date(w.createdAt).toLocaleDateString()}</span>
                  {w.feeKobo > 0 && <span className={styles.muted}>Pay {formatNaira(w.amountKobo)} (requested {formatNaira(w.requestedKobo)}, less {formatNaira(w.feeKobo)} fee)</span>}
                  <span className={styles.bank}>
                    {w.method === "bank" ? (
                      <>{w.bankName} · {w.accountNumber} · {w.accountName}</>
                    ) : (
                      <>{w.bankName} · <span className={styles.break}>{w.accountNumber}</span> · <strong>send ${w.payoutUsd?.toFixed(2)}</strong></>
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};
