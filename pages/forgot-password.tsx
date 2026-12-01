import { useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "react-router-dom";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { postForgotPassword } from "../endpoints/auth/forgot_password_POST.schema";
import form from "../components/PasswordLoginForm.module.css";
import styles from "./auth.module.css";

// "Forgot password": asks for the email and sends a one-hour reset link.
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await postForgotPassword({ email });
      setSent(r.message);
    } catch (err) {
      setError(err instanceof Error && err.name === "ZodError" ? "Enter the email you registered with." : err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.wrap}>
      <Helmet>
        <title>Forgot password | Klassroot</title>
      </Helmet>
      <div className={styles.card}>
        <Link to="/" className={styles.brand}><BrandMark /></Link>
        <h1 className={styles.title}>Forgot your password?</h1>
        {sent ? (
          <>
            <p className={styles.alt}>{sent}</p>
            <p className={styles.alt}>
              Still nothing after a few minutes? <Link to="/legal/contact">Contact us</Link> and we'll send you a reset link another way.
            </p>
            <Button asChild variant="outline"><Link to="/login">Back to log in</Link></Button>
          </>
        ) : (
          <form className={form.form} onSubmit={submit}>
            <p className={styles.alt}>Enter the email you registered with and we'll send you a link to choose a new password.</p>
            {error && <div className={form.errorMessage}>{error}</div>}
            <Input type="email" placeholder="your@email.com" autoComplete="email" required value={email} disabled={busy} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
            <Button type="submit" disabled={busy || !email.trim()} className={form.submitButton}>{busy ? "Sending…" : "Send reset link"}</Button>
          </form>
        )}
        <p className={styles.alt}>
          Remembered it? <Link to="/login">Log in</Link>
        </p>
      </div>
    </div>
  );
}