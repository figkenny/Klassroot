import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { formatNaira } from "../helpers/formatNaira";
import { getOwnerWithdrawals } from "../endpoints/admin/owner_withdrawals_GET.schema";
import { postOwnerWithdraw } from "../endpoints/admin/owner_withdraw_POST.schema";
import { postOwnerWithdrawStatus } from "../endpoints/admin/owner_withdraw_status_POST.schema";
import styles from "./AdminEarnings.module.css";

const statusVariant = { pending: "warning", paid: "success", cancelled: "outline" } as const;
const statusText = { pending: "Waiting to be paid", paid: "Paid", cancelled: "Cancelled" } as const;

// Admin: take Klassroot's own earnings out to a bank account. Nothing is sent automatically: the request sets the
// money aside, and the admin marks it paid after making the transfer.
export const AdminOwnerWithdraw = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "owner-withdrawals"], queryFn: getOwnerWithdrawals });
  const [amount, setAmount] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");

  const done = () => qc.invalidateQueries({ queryKey: ["admin"] });
  const request = useMutation({
    mutationFn: postOwnerWithdraw,
    onSuccess: () => {
      toast.success("Withdrawal recorded. Make the transfer, then mark it as paid.");
      setAmount("");
      done();
    },
    onError: (e: Error) => toast.error(e.name === "ZodError" ? "Check the amount and bank details" : e.message),
  });
  const update = useMutation({
    mutationFn: postOwnerWithdrawStatus,
    onSuccess: (_r, v) => {
      toast.success(v.action === "paid" ? "Marked as paid" : "Cancelled. The money is back in your available earnings.");
      done();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const d = q.data;
  const amountKobo = Math.round(Number(amount) * 100);

  return (
    <Panel title="Withdraw your earnings" icon={Landmark} tone="gold" description="Take Klassroot's own earnings out to your bank account.">
      {!d ? (
        <Skeleton style={{ height: 120 }} />
      ) : (
        <>
          <div className={styles.sums}>
            <div className={`${styles.sum} ${styles.sumHero}`}><b>{formatNaira(d.availableKobo)}</b><span>Available to withdraw</span></div>
            <div className={styles.sum}><b>{formatNaira(d.earnedKobo)}</b><span>Earned in total</span></div>
            <div className={styles.sum}><b>{formatNaira(d.setAsideKobo)}</b><span>Withdrawn or waiting</span></div>
          </div>
          <Input type="number" inputMode="decimal" placeholder="Amount in Naira" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount to withdraw" />
          <Input placeholder="Bank name" value={bankName} onChange={(e) => setBankName(e.target.value)} />
          <Input inputMode="numeric" maxLength={10} placeholder="Account number (10 digits)" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))} />
          <Input placeholder="Account name" value={accountName} onChange={(e) => setAccountName(e.target.value)} />
          <div>
            <Button
              disabled={request.isPending || !amount}
              onClick={() => {
                if (window.confirm(`Withdraw ${formatNaira(amountKobo)} of your earnings to ${accountName || "this account"}?`)) {
                  request.mutate({ amountKobo, bankName, accountNumber, accountName });
                }
              }}
            >
              Withdraw
            </Button>
          </div>
          <p className={styles.muted}>
            This only counts your own earnings, never members' balances. Your earnings include estimated offerwall income, which the provider pays you later, so check what has actually arrived before you withdraw.
          </p>

          {d.items.length > 0 && (
            <div>
              {d.items.map((w) => (
                <div key={w.id} className={styles.line}>
                  <div className={styles.main}>
                    <span className={styles.name}>{formatNaira(w.amountKobo)}</span>
                    <span className={styles.muted}>{w.bankName} · {w.accountNumber} · {w.accountName}</span>
                    <span className={styles.muted}>{new Date(w.createdAt).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                  </div>
                  <div className={styles.side}>
                    <Badge variant={statusVariant[w.status]}>{statusText[w.status]}</Badge>
                    {w.status === "pending" && (
                      <>
                        <Button size="sm" disabled={update.isPending} onClick={() => update.mutate({ id: w.id, action: "paid" })}>Mark as paid</Button>
                        <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ id: w.id, action: "cancel" })}>Cancel</Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Panel>
  );
};
