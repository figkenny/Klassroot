import { Helmet } from "react-helmet";
import { useSearchParams } from "react-router-dom";
import { AppHeader } from "../components/AppHeader";
import { MessagesView } from "../components/MessagesView";
import styles from "./messages.module.css";

export default function MessagesPage() {
  const [params] = useSearchParams();
  const withId = Number(params.get("with")) || null;
  const groupParam = Number(params.get("group")) || null;

  return (
    <div className={styles.page}>
      <Helmet>
        <title>Chat | Klassroot</title>
      </Helmet>
      <AppHeader />
      <MessagesView key={`${withId ?? "list"}-${groupParam ?? ""}`} initialUserId={withId} initialGroupId={groupParam} />
    </div>
  );
}