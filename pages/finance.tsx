import { useState } from "react";
import { Helmet } from "react-helmet";
import { AppHeader } from "../components/AppHeader";
import { Button } from "../components/Button";
import { FinanceCases } from "../components/FinanceCases";
import { FinanceQueue } from "../components/FinanceQueue";
import { Panel } from "../components/Panel";
import { Skeleton } from "../components/Skeleton";
import { useMe } from "../helpers/useMe";
import styles from "./finance.module.css";

// The Finance Department: withdrawal requests to pay in bulk, and payment complaints from customer service.
export default function FinancePage() {
  const { data: me } = useMe();
  const [tab, setTab] = useState<"pay" | "cases">("pay");
  const allowed = !!me && (!!me.financeRole || me.role === "admin");
  return (
    <div className={styles.page}>
      <Helmet>
        <title>Finance | Klassroot</title>
      </Helmet>
      <AppHeader />
      {!me ? (
        <Skeleton style={{ height: 160 }} />
      ) : !allowed ? (
        <Panel title="Finance"><p className={styles.muted}>This page is for the Finance Department.</p></Panel>
      ) : (
        <>
          <div className={styles.tabs}>
            <Button variant={tab === "pay" ? "primary" : "outline"} onClick={() => setTab("pay")}>Withdrawals to pay</Button>
            <Button variant={tab === "cases" ? "primary" : "outline"} onClick={() => setTab("cases")}>Payment complaints</Button>
          </div>
          {tab === "pay" ? (
            <Panel title={me.financeRole === "head" ? "Withdrawals to pay (Head of Finance)" : "Withdrawals to pay"}>
              <FinanceQueue />
            </Panel>
          ) : (
            <Panel title="Payment complaints from customer service">
              <FinanceCases canCreate={false} />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
