import { useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useSearchParams } from "react-router-dom";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { postResetPassword } from "../endpoints/auth/reset_password_POST.schema";
import form from "../components/PasswordLoginForm.module.css";
import styles from "./auth.module.css";

// The page the emailed link opens: choose a new password.
export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (password !== again) return setError("The two passwords don't match.");
    setBusy(true);
    try {
      await postResetPassword({ token, password });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error && err.name === "ZodError" ? "This reset link isn't valid. Please request a new one." : err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.wrap}>
      <Helmet>
        <title>Choose a new password | Klassroot</title>
      </Helmet>
      <div className={styles.card}>
        <Link to="/" className={styles.brand}><BrandMark /></Link>
        {!token ? (
          <>
            <h1 className={styles.title}>Link not valid</h1>
            <p className={styles.alt}>This reset link is incomplete. Please request a new one.</p>
            <Button asChild><Link to="/forgot-password">Request a new link</Link></Button>
          </>
        ) : done ? (
          <>
            <h1 className={styles.title}>Password changed</h1>
            <p className={styles.alt}>Your password has been changed and you were signed out on other devices. Log in with your new password.</p>
            <Button asChild><Link to="/login">Log in</Link></Button>
          </>
        ) : (
          <>
            <h1 className={styles.title}>Choose a new password</h1>
            <form className={form.form} onSubmit={submit}>
              {error && (
                <div className={form.errorMessage}>
                  {error} {/expired|invalid|isn't valid/i.test(error) && <Link to="/forgot-password">Request a new link</Link>}
                </div>
              )}
              <Input type="password" placeholder="New password (at least 8 characters)" autoComplete="new-password" value={password} disabled={busy} onChange={(e) => setPassword(e.target.value)} aria-label="New password" />
              <Input type="password" placeholder="Type it again" autoComplete="new-password" value={again} disabled={busy} onChange={(e) => setAgain(e.target.value)} aria-label="Confirm new password" />
              <Button type="submit" disabled={busy || !password} className={form.submitButton}>{busy ? "Saving…" : "Change password"}</Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}