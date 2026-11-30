import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { BookOpenCheck, BriefcaseBusiness, GraduationCap, Trophy } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { LagosClock } from "./LagosClock";
import styles from "./AuthShell.module.css";

// The part of the day in Lagos, whatever the device's own clock says
export const lagosGreeting = (now = new Date()): string => {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "numeric", hour12: false }).format(now)) % 24;
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};

// What a member can do on Klassroot, laid out like a school timetable. Each row is a real feature of the app.
const BOARD = [
  { tone: "blue", icon: GraduationCap, title: "Live classes", text: "Join a tutor's class from your phone and ask questions as you go." },
  { tone: "gold", icon: BookOpenCheck, title: "Courses and exams", text: "Pass the exam and get a certificate anyone can check online." },
  { tone: "green", icon: Trophy, title: "Quiz Arena", text: "Compete in timed rounds for real prizes." },
  { tone: "white", icon: BriefcaseBusiness, title: "Jobs", text: "Post a job or take one, with payment held safely until the work is approved." },
] as const;

// Shared frame for the log-in and sign-up pages: a blue "timetable" stage beside a clean form panel.
export const AuthShell = ({ mode, children }: { mode: "login" | "register"; children: ReactNode }) => (
  <div className={styles.page}>
    <aside className={styles.stage}>
      <div className={styles.stageTop}>
        <Link to="/" className={styles.brand} aria-label="Klassroot home">
          <BrandMark onDark />
        </Link>
        <LagosClock className={styles.clock} />
      </div>

      <h2 className={styles.headline}>Learn it. Teach it. Earn from it.</h2>
      <p className={styles.lede}>One place for classes, exams and paid work, built for Nigeria and priced in naira.</p>

      <ol className={styles.board} aria-label="What you can do on Klassroot">
        {BOARD.map((row, i) => (
          <li key={row.title} className={`${styles.row} ${styles[row.tone]}`} style={{ animationDelay: `${120 + i * 110}ms` }}>
            <span className={styles.tab}><row.icon size={18} /></span>
            <span className={styles.rowText}>
              <strong>{row.title}</strong>
              <span>{row.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </aside>

    <main className={styles.panel}>
      <div className={styles.switch} role="tablist" aria-label="Account">
        <Link to="/login" role="tab" aria-selected={mode === "login"} className={mode === "login" ? styles.on : undefined}>Log in</Link>
        <Link to="/register" role="tab" aria-selected={mode === "register"} className={mode === "register" ? styles.on : undefined}>Sign up</Link>
      </div>
      <div className={styles.form}>{children}</div>
      <p className={styles.assure}>Add money by card, bank transfer or USSD. There is no fee to create an account.</p>
    </main>
  </div>
);
