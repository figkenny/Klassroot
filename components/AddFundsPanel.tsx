import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { PlusCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { useMe } from "../helpers/useMe";
import { formatNaira } from "../helpers/formatNaira";
import { getWalletDeposits } from "../endpoints/wallet/deposits_GET.schema";
import { postEmployerPay } from "../endpoints/employer/pay_POST.schema";
import styles from "./AddFundsPanel.module.css";

// Anyone can add money to their Klassroot balance with a secure online payment (Paystack).
// The balance is credited only after the payment is confirmed server-to-server.
export const AddFundsPanel = () => {
  const { data: me } = useMe();
  const [amount, setAmount] = useState("");
  const deposits = useQuery({ queryKey: ["wallet", "deposits"], queryFn: getWalletDeposits, staleTime: 30 * 1000 });

  const pay = useMutation({
    mutationFn: postEmployerPay,
    onSuccess: (r) => {
      // hand over to the secure payment page
      window.location.href = r.link;
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const quick = [1000, 2000, 5000, 10000];
  return (
    <Panel title="Add funds" icon={PlusCircle} tone="gold" description="Top up your balance with a card, bank transfer or USSD.">
      <p className={styles.muted}>
        Your balance updates as soon as the payment is confirmed. Current balance: <strong>{formatNaira(me?.balanceKobo ?? 0)}</strong>.
      </p>
      <div className={styles.quick}>
        {quick.map((n) => (
          <Button key={n} size="sm" variant="outline" onClick={() => setAmount(String(n))}>
            {formatNaira(n * 100)}
          </Button>
        ))}
      </div>
      <Input
        type="number"
        inputMode="decimal"
        placeholder="Amount in Naira (minimum ₦500)"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <Button disabled={pay.isPending} onClick={() => pay.mutate({ amountKobo: Math.round(Number(amount) * 100) })}>
        {pay.isPending ? "Opening secure payment…" : "Pay online"}
      </Button>
      <p className={styles.muted}>
        Deposited money can be used for payments on Klassroot. It can only be withdrawn to a bank once it has been spent;
        money you earn stays withdrawable.
      </p>
      {deposits.data && deposits.data.items.length > 0 && (
        <ul className={styles.list}>
          {deposits.data.items.map((d) => (
            <li key={d.id} className={styles.row}>
              <span>
                {formatNaira(d.amountKobo)} <span className={styles.muted}>· {new Date(d.createdAt).toLocaleDateString()}</span>
              </span>
              <Badge variant={d.status === "confirmed" ? "success" : d.status === "pending" ? "warning" : "destructive"}>
                {d.status === "confirmed" ? "Paid" : d.status === "pending" ? "Awaiting payment" : "Failed"}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};