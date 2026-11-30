import { Helmet } from "react-helmet";
import { AppHeader } from "../components/AppHeader";
import { QuizArena } from "../components/QuizArena";
import styles from "./quiz.module.css";

export default function QuizPage() {
  return (
    <div className={styles.page}>
      <Helmet>
        <title>Quiz Arena | Klassroot</title>
      </Helmet>
      <AppHeader />
      <QuizArena />
    </div>
  );
}