import { useEffect, useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { Button } from "../components/Button";
import { Spinner } from "../components/Spinner";
import { postEmployerPayVerify } from "../endpoints/employer/pay_verify_POST.schema";
import styles from "./payment.return.module.css";

type Phase = "checking" | "confirmed" | "pending" | "cancelled" | "unknown";

// Where Paystack sends people back to (with ?reference=…). The balance is only credited after OUR server has
// confirmed the payment with Paystack; nothing in the address bar is ever trusted.
export default function PaymentReturnPage() {
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const reference = params.get("reference") ?? params.get("trxref") ?? "";
  const cancelled = params.get("status") === "cancelled";
  const [phase, setPhase] = useState<Phase>(cancelled ? "cancelled" : reference ? "checking" : "unknown");
  const [detail, setDetail] = useState("");

  useEffect(() => {
    if (cancelled || !reference) return;
    let stopped = false;
    const run = async (attempt: number) => {
      try {
        const r = await postEmployerPayVerify({ reference });
        if (stopped) return;
        if (r.status === "confirmed") {
          setPhase("confirmed");
          qc.invalidateQueries({ queryKey: ["me"] });
          qc.invalidateQueries({ queryKey: ["employer"] });
          qc.invalidateQueries({ queryKey: ["wallet"] });
          qc.invalidateQueries({ queryKey: ["worker"] });
          return;
        }
        if (r.detail) setDetail(r.detail);
        if (r.status === "unknown") {
          setPhase("unknown");
          return;
        }
      } catch {
        // fall through and retry
      }
      if (attempt >= 6) {
        if (!stopped) setPhase("pending");
        return;
      }
      setTimeout(() => !stopped && run(attempt + 1), 3000);
    };
    run(1);
    return () => {
      stopped = true;
    };
  }, [reference, cancelled, qc]);

  return (
    <div className={styles.wrap}>
      <Helmet>
        <title>Payment | Klassroot</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className={styles.card}>
        {phase === "checking" && (
          <>
            <div className={`${styles.icon} ${styles.wait}`}><Spinner /></div>
            <h1 className={styles.title}>Confirming your payment</h1>
            <p className={styles.text}>Please wait a moment. Do not close this page.</p>
          </>
        )}
        {phase === "confirmed" && (
          <>
            <div className={`${styles.icon} ${styles.ok}`}><CheckCircle2 size={34} /></div>
            <h1 className={styles.title}>Payment successful</h1>
            <p className={styles.text}>Your balance has been updated. You can now join classes, enroll in courses and more.</p>
          </>
        )}
        {phase === "pending" && (
          <>
            <div className={`${styles.icon} ${styles.wait}`}><Clock size={34} /></div>
            <h1 className={styles.title}>Still processing</h1>
            <p className={styles.text}>
              We haven't received confirmation yet. If you were charged, your balance will update automatically
              within a few minutes. You do not need to pay again.
            </p>
            {detail && <p className={styles.text} style={{ fontSize: "0.8rem", opacity: 0.75 }}>Details for support: {detail}</p>}
          </>
        )}
        {phase === "cancelled" && (
          <>
            <div className={`${styles.icon} ${styles.bad}`}><XCircle size={34} /></div>
            <h1 className={styles.title}>Payment cancelled</h1>
            <p className={styles.text}>No money was taken. You can try again any time.</p>
          </>
        )}
        {phase === "unknown" && (
          <>
            <div className={`${styles.icon} ${styles.bad}`}><XCircle size={34} /></div>
            <h1 className={styles.title}>We couldn't find this payment</h1>
            <p className={styles.text}>Go back to your dashboard and check your balance, or message the Admin for help.</p>
          </>
        )}
        <Button asChild size="lg"><Link to="/dashboard">Back to dashboard</Link></Button>
      </div>
    </div>
  );
}