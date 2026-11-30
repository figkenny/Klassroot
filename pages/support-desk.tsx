import { Helmet } from "react-helmet";
import { AppHeader } from "../components/AppHeader";
import { Panel } from "../components/Panel";
import { Skeleton } from "../components/Skeleton";
import { SupportDesk } from "../components/SupportDesk";
import { FinanceCases } from "../components/FinanceCases";
import { useMe } from "../helpers/useMe";
import styles from "./support-desk.module.css";

// For customer service representatives (and admins): members' complaints and disputes.
export default function SupportDeskPage() {
  const { data: me } = useMe();
  const allowed = !!me && (me.isSupportAgent || me.role === "admin");
  return (
    <div className={styles.page}>
      <Helmet>
        <title>Support desk | Klassroot</title>
      </Helmet>
      <AppHeader />
      {!me ? (
        <Skeleton style={{ height: 160 }} />
      ) : !allowed ? (
        <Panel title="Support desk"><p className={styles.muted}>This page is for the customer support team.</p></Panel>
      ) : (
        <Panel title="Support desk">
          <SupportDesk />
        </Panel>
      )}
      {allowed && (
        <Panel title="Payment complaints to Finance">
          <p className={styles.muted}>
            When a member reports a payment problem (a withdrawal that did not arrive, a wrong amount), send it to the Finance
            Department here and follow their answer.
          </p>
          <FinanceCases canCreate />
        </Panel>
      )}
    </div>
  );
}