import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Landmark } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { useMe } from "../helpers/useMe";
import { formatNaira } from "../helpers/formatNaira";
import { isPaymentDay, PAYMENT_DAY_CLOSED_MESSAGE } from "../helpers/paymentDay";
import { PaymentDayNotice } from "./PaymentDayNotice";
import { platformRules } from "../helpers/platformRules";
import { WITHDRAWAL_FEE_PERCENT, withdrawalFeeKobo, withdrawalNetKobo } from "../helpers/walletFees";
import { getBanks } from "../endpoints/bank/list_GET.schema";
import { postBankResolve } from "../endpoints/bank/resolve_POST.schema";
import { postWorkerWithdraw } from "../endpoints/worker/withdraw_POST.schema";
import styles from "./WithdrawForm.module.css";

export const WithdrawForm = () => {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const banks = useQuery({ queryKey: ["bank", "list"], queryFn: getBanks, staleTime: 60 * 60 * 1000 });
  const bankList = banks.data?.banks ?? [];
  const verifiable = bankList.length > 0;

  const [amount, setAmount] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [manualBank, setManualBank] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [manualName, setManualName] = useState("");
  const [confirming, setConfirming] = useState(false);

  const bankName = verifiable ? bankList.find((b) => b.code === bankCode)?.name ?? "" : manualBank.trim();
  const ready10 = /^\d{10}$/.test(accountNumber);

  // Ask the bank who owns the account (checked again on the server when you confirm)
  const resolved = useQuery({
    queryKey: ["bank", "resolve", bankCode, accountNumber],
    queryFn: () => postBankResolve({ bankCode, accountNumber }),
    enabled: verifiable && !!bankCode && ready10,
    retry: false,
    staleTime: 10 * 60 * 1000,
  });

  useEffect(() => setConfirming(false), [amount, bankCode, accountNumber, manualBank, manualName]);

  const amountKobo = Math.round(Number(amount) * 100);
  const accountName = verifiable ? resolved.data?.accountName ?? "" : manualName.trim();

  const withdraw = useMutation({
    mutationFn: postWorkerWithdraw,
    onSuccess: () => {
      toast.success("Your withdrawal request has been received and is being processed.");
      setAmount("");
      setConfirming(false);
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["worker"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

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
    if (!bankName || !ready10 || accountName.length < 2) {
      toast.error(verifiable ? "Choose your bank and enter a valid 10-digit account number." : "Fill in your bank details.");
      return;
    }
    setConfirming(true);
  };

  return (
    <Panel title="Withdraw to your bank" icon={Landmark} tone="brand" description={`A ${WITHDRAWAL_FEE_PERCENT}% fee applies to every withdrawal.`}>
      <PaymentDayNotice />
      <p className={styles.muted}>
        Withdrawable: <strong>{formatNaira(me?.withdrawableKobo ?? 0)}</strong> (money you earned). Minimum withdrawal is{" "}
        {formatNaira(platformRules.minWithdrawKobo)}. A {WITHDRAWAL_FEE_PERCENT}% withdrawal fee is taken from the amount you withdraw.
      </p>
      <Input
        type="number"
        inputMode="decimal"
        placeholder="Amount in Naira"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />

      {verifiable ? (
        <Select value={bankCode} onValueChange={setBankCode}>
          <SelectTrigger><SelectValue placeholder="Choose your bank" /></SelectTrigger>
          <SelectContent>
            {bankList.map((b) => (
              <SelectItem key={b.code} value={b.code}>{b.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input placeholder="Bank name" value={manualBank} onChange={(e) => setManualBank(e.target.value)} />
      )}

      <Input
        inputMode="numeric"
        maxLength={10}
        placeholder="Account number (10 digits)"
        value={accountNumber}
        onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))}
      />

      {verifiable ? (
        <>
          {resolved.isFetching && <p className={styles.muted}>Checking account…</p>}
          {resolved.data && (
            <p className={styles.verified}><CheckCircle2 size={16} /> {resolved.data.accountName}</p>
          )}
          {resolved.error && <p className={styles.error}>{(resolved.error as Error).message}</p>}
        </>
      ) : (
        <Input placeholder="Account name" value={manualName} onChange={(e) => setManualName(e.target.value)} />
      )}

      {!confirming ? (
        <Button onClick={review} disabled={isPaymentDay()}>Review withdrawal</Button>
      ) : (
        <div className={styles.summary}>
          <strong>Please confirm</strong>
          <div className={styles.line}><span>Amount</span><strong>{formatNaira(amountKobo)}</strong></div>
          <div className={styles.line}><span>Withdrawal fee ({WITHDRAWAL_FEE_PERCENT}%)</span><strong>-{formatNaira(withdrawalFeeKobo(amountKobo))}</strong></div>
          <div className={styles.line}><span>You receive</span><strong>{formatNaira(withdrawalNetKobo(amountKobo))}</strong></div>
          <div className={styles.line}><span>Bank</span><strong>{bankName}</strong></div>
          <div className={styles.line}><span>Account</span><strong>{accountNumber}</strong></div>
          <div className={styles.line}><span>Name</span><strong>{accountName}</strong></div>
          <p className={styles.muted}>Withdrawals are reviewed before they are paid to your bank account.</p>
          <div className={styles.actions}>
            <Button
              disabled={withdraw.isPending}
              onClick={() =>
                withdraw.mutate({
                  amountKobo,
                  bankCode: verifiable ? bankCode : undefined,
                  bankName,
                  accountNumber,
                  accountName: verifiable ? undefined : manualName.trim(),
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