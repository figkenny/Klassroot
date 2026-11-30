import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { useMe } from "../helpers/useMe";
import { formatNaira } from "../helpers/formatNaira";
import { isPaymentDay, PAYMENT_DAY_CLOSED_MESSAGE } from "../helpers/paymentDay";
import { PaymentDayNotice } from "./PaymentDayNotice";
import { platformRules } from "../helpers/platformRules";
import { WITHDRAWAL_FEE_PERCENT, withdrawalFeeKobo, withdrawalNetKobo } from "../helpers/walletFees";
import {
  computeUsdPayout,
  isValidPaypalEmail,
  isValidUsdtAddress,
  type UsdtNetwork,
} from "../helpers/altPayoutRules";
import { getPayoutMethods } from "../endpoints/worker/payout_methods_GET.schema";
import { postWithdrawAlt } from "../endpoints/worker/withdraw_alt_POST.schema";
import styles from "./WithdrawForm.module.css";

// PayPal / USDT withdrawals. Only shown when the admin has switched a method on. They are paid by hand after review.
export const AltWithdrawForm = () => {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["worker", "payout-methods"], queryFn: getPayoutMethods, staleTime: 60 * 1000 });
  const methods = q.data?.methods ?? [];
  const rate = q.data?.nairaPerUsd ?? 0;

  const [method, setMethod] = useState<"paypal" | "usdt">("paypal");
  const [network, setNetwork] = useState<UsdtNetwork>("TRC20");
  const [amount, setAmount] = useState("");
  const [destination, setDestination] = useState("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (methods.length > 0 && !methods.some((m) => m.method === method)) setMethod(methods[0].method);
  }, [methods, method]);
  useEffect(() => setConfirming(false), [amount, destination, method, network]);

  const withdraw = useMutation({
    mutationFn: postWithdrawAlt,
    onSuccess: (r) => {
      toast.success(`Your withdrawal request has been received. We'll review it and send about $${r.payoutUsd.toFixed(2)}.`);
      setAmount("");
      setConfirming(false);
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["worker"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (methods.length === 0) return null;
  const cfg = methods.find((m) => m.method === method) ?? methods[0];
  const amountKobo = Math.round(Number(amount) * 100);
  const dest = method === "paypal" ? destination.trim().toLowerCase() : destination.trim();
  const payout =
    Number.isFinite(amountKobo) && amountKobo > 0
      ? computeUsdPayout({ amountKobo: withdrawalNetKobo(amountKobo), koboPerUsd: Math.round(rate * 100), feeUsdMicro: Math.round(cfg.feeUsd * 1_000_000) })
      : null;
  const destOk = method === "paypal" ? isValidPaypalEmail(dest) : isValidUsdtAddress(network, dest);
  const label = method === "usdt" ? `USDT (${network})` : "PayPal";

  const review = () => {
    if (isPaymentDay()) {
      toast.error(PAYMENT_DAY_CLOSED_MESSAGE);
      return;
    }
    if (!Number.isFinite(amountKobo) || amountKobo < platformRules.minWithdrawKobo) {
      toast.error(`Minimum withdrawal is ${formatNaira(platformRules.minWithdrawKobo)}`);
      return;
    }
    if (amountKobo > (me?.withdrawableKobo ?? 0)) {
      toast.error("You can only withdraw money you earned. Deposited money is for payments on Klassroot.");
      return;
    }
    if (!destOk) {
      toast.error(method === "paypal" ? "Enter the email address of your PayPal account." : `Enter a valid USDT ${network} address.`);
      return;
    }
    if (!payout) {
      toast.error("That amount is too small after the fee. Please withdraw a larger amount.");
      return;
    }
    setConfirming(true);
  };

  return (
    <Panel title="Withdraw to PayPal or USDT" icon={Globe} tone="brand">
      <PaymentDayNotice />
      <p className={styles.muted}>
        Paid in US dollars at ₦{rate.toLocaleString()} per $1, after the {WITHDRAWAL_FEE_PERCENT}% withdrawal fee and a ${cfg.feeUsd.toFixed(2)} payout fee. These payouts are sent by
        hand after review, so they take longer than bank transfers.
      </p>
      <div className={styles.actions}>
        {methods.map((m) => (
          <Button key={m.method} size="sm" variant={method === m.method ? "primary" : "outline"} onClick={() => setMethod(m.method)}>
            {m.label}
          </Button>
        ))}
      </div>
      {method === "usdt" && (
        <div className={styles.actions}>
          {cfg.networks.map((n) => (
            <Button key={n} size="sm" variant={network === n ? "primary" : "outline"} onClick={() => setNetwork(n as UsdtNetwork)}>
              {n}
            </Button>
          ))}
        </div>
      )}
      <Input
        type="number"
        inputMode="decimal"
        placeholder="Amount in Naira"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <Input
        placeholder={method === "paypal" ? "Your PayPal email address" : `Your USDT ${network} wallet address`}
        value={destination}
        onChange={(e) => setDestination(e.target.value)}
      />
      {method === "usdt" && (
        <p className={styles.error}>
          Crypto sent to a wrong address or network cannot be recovered. Double-check both before confirming.
        </p>
      )}
      {payout && <p className={styles.verified}>You will receive about ${(payout.netMicro / 1_000_000).toFixed(2)}</p>}

      {!confirming ? (
        <Button onClick={review} disabled={isPaymentDay()}>Review withdrawal</Button>
      ) : (
        <div className={styles.summary}>
          <strong>Please confirm</strong>
          <div className={styles.line}><span>Amount</span><strong>{formatNaira(amountKobo)}</strong></div>
          <div className={styles.line}><span>Method</span><strong>{label}</strong></div>
          <div className={styles.line}><span>Send to</span><strong style={{ wordBreak: "break-all" }}>{dest}</strong></div>
          <div className={styles.line}><span>Withdrawal fee ({WITHDRAWAL_FEE_PERCENT}%)</span><strong>-{formatNaira(withdrawalFeeKobo(amountKobo))}</strong></div>
          <div className={styles.line}><span>Payout fee</span><strong>${cfg.feeUsd.toFixed(2)}</strong></div>
          <div className={styles.line}><span>You receive</span><strong>${((payout?.netMicro ?? 0) / 1_000_000).toFixed(2)}</strong></div>
          <div className={styles.actions}>
            <Button
              disabled={withdraw.isPending}
              onClick={() =>
                withdraw.mutate({
                  method,
                  amountKobo,
                  destination: dest,
                  network: method === "usdt" ? network : undefined,
                })
              }
            >
              Confirm withdrawal
            </Button>
            <Button variant="outline" onClick={() => setConfirming(false)}>Edit</Button>
          </div>
        </div>
      )}
    </Panel>
  );
};