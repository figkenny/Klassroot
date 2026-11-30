import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { formatNaira } from "../helpers/formatNaira";
import { MIN_CASHOUT_KOBO, VOUCHER_CASHOUT_FEE_PERCENT, WITHDRAWAL_FEE_PERCENT, cashoutFeeKobo, cashoutNetKobo } from "../helpers/walletFees";
import { postVoucherCashout } from "../endpoints/voucher/cashout_POST.schema";
import styles from "./GiftVouchers.module.css";

// Gift money is spend-only by default. Here a member can unlock some of it for withdrawal by giving up 30% to Klassroot.
export const GiftCashout = ({ cashableKobo }: { cashableKobo: number }) => {
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const kobo = Math.round(Number(amount) * 100);
  const valid = Number.isInteger(kobo) && kobo >= MIN_CASHOUT_KOBO && kobo <= cashableKobo;

  const cash = useMutation({
    mutationFn: postVoucherCashout,
    onSuccess: (r) => {
      toast.success(`${formatNaira(r.netKobo)} is now withdrawable (${formatNaira(r.feeKobo)} fee)`);
      setAmount("");
      qc.invalidateQueries({ queryKey: ["voucher"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["wallet"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (cashableKobo <= 0) return null;
  return (
    <Panel title="Cash out gift money">
      <div className={styles.col}>
        <p className={styles.muted}>
          You have <strong>{formatNaira(cashableKobo)}</strong> of gift money. It can be spent on classes, courses and the Quiz Arena for free. To withdraw it to your bank instead,
          you give up {VOUCHER_CASHOUT_FEE_PERCENT}% to Klassroot and the rest becomes withdrawable. (The usual {WITHDRAWAL_FEE_PERCENT}% withdrawal fee applies when you withdraw.)
        </p>
        <div className={styles.row}>
          <Input type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount in Naira" aria-label="Amount to cash out" style={{ maxWidth: 200 }} />
          <Button size="sm" variant="outline" onClick={() => setAmount(String(cashableKobo / 100))}>All of it</Button>
        </div>
        {valid && (
          <p className={styles.muted}>
            {formatNaira(kobo)} - {formatNaira(cashoutFeeKobo(kobo))} fee = <strong>{formatNaira(cashoutNetKobo(kobo))}</strong> withdrawable.
          </p>
        )}
        <div className={styles.row}>
          <Button
            disabled={!valid || cash.isPending}
            onClick={() =>
              window.confirm(`Give up ${formatNaira(cashoutFeeKobo(kobo))} (${VOUCHER_CASHOUT_FEE_PERCENT}%) to make ${formatNaira(cashoutNetKobo(kobo))} withdrawable? This can't be undone.`) &&
              cash.mutate({ amountKobo: kobo })
            }
          >
            {cash.isPending ? "Working…" : "Make withdrawable"}
          </Button>
        </div>
        {kobo > cashableKobo && <p className={styles.muted}>You can cash out up to {formatNaira(cashableKobo)}.</p>}
        {kobo > 0 && kobo < MIN_CASHOUT_KOBO && <p className={styles.muted}>The smallest amount is {formatNaira(MIN_CASHOUT_KOBO)}.</p>}
      </div>
    </Panel>
  );
};
