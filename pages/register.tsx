import { Helmet } from "react-helmet";
import { Link, useSearchParams } from "react-router-dom";
import { PasswordRegisterForm } from "../components/PasswordRegisterForm";
import { AuthShell } from "../components/AuthShell";
import styles from "./auth.module.css";

export default function RegisterPage() {
  const [params] = useSearchParams();
  const ref = (params.get("ref") ?? "").trim().toUpperCase();
  const tutorInvite = params.get("tutor") === "1";
  return (
    <AuthShell mode="register">
      <Helmet>
        <title>Sign up | Klassroot</title>
      </Helmet>
      <h1 className={styles.heading}>{tutorInvite ? "Teach on Klassroot." : "Create your account."}</h1>
      <p className={styles.sub}>
        {tutorInvite
          ? "You've been invited to teach. Sign up as a member, then click Teach on your dashboard to apply and start earning from your classes and courses."
          : "Free to join. You only pay when you join a class or course."}
      </p>
      <PasswordRegisterForm
        lockReferral={!!ref}
        defaultValues={{ email: "", password: "", displayName: "", accountType: "worker", referralCode: ref }}
      />
      <p className={styles.alt}>
        By signing up you agree to our <Link to="/legal/terms">Terms &amp; Conditions</Link> and{" "}
        <Link to="/legal/privacy">Privacy Policy</Link>.
      </p>
    </AuthShell>
  );
}
