import { Helmet } from "react-helmet";
import { AppHeader } from "../components/AppHeader";
import { MessagesView } from "../components/MessagesView";
import styles from "./messages.module.css";

export default function MessagesPage() {
  return (
    <div className={styles.page}>
      <Helmet>
        <title>Chat | Klassroot</title>
      </Helmet>
      <AppHeader />
      <MessagesView />
    </div>
  );
}