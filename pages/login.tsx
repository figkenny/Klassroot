import { Helmet } from "react-helmet";
import { Link } from "react-router-dom";
import { PasswordLoginForm } from "../components/PasswordLoginForm";
import { AuthShell, lagosGreeting } from "../components/AuthShell";
import styles from "./auth.module.css";

export default function LoginPage() {
  return (
    <AuthShell mode="login">
      <Helmet>
        <title>Log in | Klassroot</title>
      </Helmet>
      <h1 className={styles.heading}>{lagosGreeting()}.</h1>
      <p className={styles.sub}>Log in to your classes, wallet and messages.</p>
      <PasswordLoginForm />
      <p className={styles.alt}>
        <Link to="/forgot-password">Forgot your password?</Link>
      </p>
    </AuthShell>
  );
}
