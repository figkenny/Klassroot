import { Helmet } from "react-helmet";
import { Navigate } from "react-router-dom";
import { AppHeader } from "../components/AppHeader";
import { HolidayBanner } from "../components/HolidayBanner";
import { InviteBanner } from "../components/InviteBanner";
import { TelegramBanner } from "../components/TelegramBanner";
import { NewsBanner } from "../components/NewsBanner";
import { EmployerView } from "../components/EmployerView";
import { Skeleton } from "../components/Skeleton";
import { WorkerView } from "../components/WorkerView";
import { useMe } from "../helpers/useMe";
import styles from "./dashboard.module.css";

export default function DashboardPage() {
  const { data: me, error } = useMe();

  if (me?.role === "admin") return <Navigate to="/admin" replace />;

  return (
    <div className={styles.page}>
      <Helmet>
        <title>Dashboard | Klassroot</title>
      </Helmet>
      <AppHeader />
      {me && <NewsBanner />}
      {me && <InviteBanner />}
      {me && <HolidayBanner />}
      {me && <TelegramBanner />}
      {error && !me ? (
        <p className={styles.muted}>{(error as Error).message}</p>
      ) : !me ? (
        <Skeleton style={{ height: 240 }} />
      ) : me.accountType === "employer" ? (
        <EmployerView />
      ) : (
        <WorkerView />
      )}
    </div>
  );
}